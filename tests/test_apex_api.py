"""Local /ask tests. Only synthetic references and a simulated local model."""
from dataclasses import replace
import json
from pathlib import Path
import re
import tempfile
import unittest
from unittest.mock import Mock, patch

import httpx
from fastapi.testclient import TestClient

from test_apex_rag import fixtures
from tools.apex_api import _copied, _problem, COPY_WORDS, Claim, create_app, load_index, Ollama
from tools.apex_chroma import IndexProblem, write_snapshot
from tools.apex_rag import HybridIndex
from tools.apex_recover import write_template


class Ask(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.chunks = fixtures()

    def setUp(self):
        self.index = HybridIndex(self.chunks, vectors=[[1, 0], [0, 1], [-1, 0]])
        self.model = Mock()
        self.claim = {"ref": 1, "text": "The count for amber is three.", "evidence": "amber | 3"}
        self.model.draft.return_value = {"claims": [self.claim]}
        self.model.verify.return_value = {"supported": True}
        self.client = self.api()

    def api(self, **kwargs):
        return TestClient(create_app(self.index, self.model, **kwargs), base_url="http://localhost")

    def test_optional_app_serves_one_file_and_marks_local_mode(self):
        self.assertEqual(self.client.get("/").status_code, 404)
        with tempfile.TemporaryDirectory() as folder:
            page = Path(folder) / "synthetic.html"
            page.write_text('<!DOCTYPE html><html><head></head><body>synthetic<script>window.ApexLocal</script></body></html>')
            client = self.api(app_file=page)
            result = client.get("/")
            self.assertEqual(result.status_code, 200)
            self.assertIn('<meta name="apex-local" content="/ask">', result.text)
            self.assertEqual(result.headers["cache-control"], "no-store")
            self.assertEqual(client.get("/synthetic.html").status_code, 404)
            self.assertEqual(client.get("/review.csv").status_code, 404)

    def test_health_readiness_and_stats_report_state_without_content(self):
        self.assertEqual(self.client.get("/health").json(), {"status": "ok"})
        self.model.ready.return_value = True
        self.assertEqual(self.client.get("/ready").json(), {"status": "ready"})
        self.model.ready.return_value = False
        down = self.client.get("/ready")
        self.assertEqual((down.status_code, down.json()), (503, {"status": "unavailable"}))
        self.model.ready.return_value = True
        self.index = HybridIndex([])
        self.assertEqual(self.api().get("/ready").status_code, 503)
        reply = self.client.get("/stats")
        self.assertEqual(set(reply.json()), {"passages", "content_types", "verification", "chapters", "pages",
                                            "dense", "dimensions", "rerank"})
        self.assertEqual(reply.json()["passages"], len(self.chunks))
        for chunk in self.chunks:
            for private in (chunk.id, chunk.source, chunk.section, chunk.text):
                self.assertNotIn(json.dumps(private), reply.text)

    def test_status_endpoints_keep_the_access_rules(self):
        origin = "https://tutor.example.ts.net:8443"
        guarded = self.api(tailscale_origin=origin, tailscale_login="owner@example.com")
        for path in ("/health", "/ready", "/stats"):
            with self.subTest(path=path):
                self.assertEqual(guarded.get(path).status_code, 403)
                self.assertEqual(self.client.get(path, headers={"x-forwarded-for": "10.0.0.1"}).status_code, 403)
                self.assertEqual(self.client.get(path, headers={"host": "evil.example"}).status_code, 400)
                self.assertEqual(self.client.get(path).headers["cache-control"], "no-store")

    def test_an_app_without_the_hooks_is_refused(self):
        with tempfile.TemporaryDirectory() as folder:
            page = Path(folder) / "old.html"
            page.write_text("<!DOCTYPE html><html><head></head><body></body></html>")
            with self.assertRaisesRegex(IndexProblem, "predates"):
                self.api(app_file=page)

    def test_tailscale_requires_a_specific_https_origin_and_login(self):
        origin = "https://tutor.example.ts.net:8443"
        for url, user in [(origin, None), (None, "owner@example.com"), (origin, ""),
                          (origin, "*"), (origin, "a,b"), ("http://tutor.example.ts.net", "owner"),
                          ("https://*.example.ts.net", "owner"), ("https://example.com", "owner"),
                          (origin + "/path", "owner"), (origin + "?query", "owner"),
                          ("https://user@tutor.example.ts.net", "owner"), (origin + "0", "owner")]:
            with self.subTest(url=url), self.assertRaises(ValueError):
                self.api(tailscale_origin=url, tailscale_login=user)

    def test_tailscale_guards_page_and_ask(self):
        host = "tutor.example.ts.net:8443"
        origin = "https://" + host
        headers = {"x-forwarded-proto": "https", "x-forwarded-host": host,
                   "tailscale-user-login": "owner@example.com"}
        with tempfile.TemporaryDirectory() as folder:
            page = Path(folder) / "demo.html"
            page.write_text("<head></head><body>demo marker ApexLocal</body>")
            app = create_app(self.index, self.model, app_file=page,
                             tailscale_origin=origin, tailscale_login="owner@example.com")
            client = TestClient(app, base_url="http://" + host, client=("127.0.0.1", 1234))
            for override in ({"tailscale-user-login": "another@example.com"},
                             {"tailscale-user-login": None}, {"x-forwarded-proto": "http"},
                             {"x-forwarded-host": "another.example.ts.net"}, {"host": "localhost"},
                             {"host": "tutor.example.ts.net"}, {"origin": "https://another.example.ts.net"}):
                bad = {k: v for k, v in {**headers, **override}.items() if v is not None}
                for path in ("/", "/openapi.json", "/ask"):
                    response = client.request("POST" if path == "/ask" else "GET", path,
                        headers=bad, json={"question": "amber"} if path == "/ask" else None)
                    self.assertEqual(response.status_code, 403)
                    self.assertEqual(response.headers["cache-control"], "no-store")
                    self.assertNotIn("demo marker", response.text)
                    self.assertNotIn("example.com", response.text)
            duplicate = [*headers.items(), ("tailscale-user-login", "owner@example.com")]
            self.assertEqual(client.get("/", headers=duplicate).status_code, 403)
            remote = TestClient(app, base_url="http://" + host, client=("192.0.2.2", 1234))
            self.assertEqual(remote.get("/", headers=headers).status_code, 403)
            self.assertEqual(client.post("/ask", headers=headers, json={"question": "amber"}).status_code, 403)
            self.model.draft.assert_not_called()
            self.assertIn("apex-local", client.get("/", headers=headers).text)
            answer = client.post("/ask", headers={**headers, "origin": origin}, json={"question": "amber"})
            self.assertEqual(answer.status_code, 200)
            self.assertEqual(answer.json()["citations"][0]["table_id"], "T1")

    def test_loopback_mode_declines_proxy_traffic(self):
        result = self.client.post("/ask", json={"question": "amber"},
                                  headers={"tailscale-user-login": "owner@example.com",
                                           "x-forwarded-proto": "https"})
        self.assertEqual(result.status_code, 403)
        self.model.draft.assert_not_called()

    def test_citation_is_server_owned(self):
        result = self.client.post("/ask", json={"question": "  amber  "})
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.headers["cache-control"], "no-store")
        citation = self.chunks[1].citation()
        del citation["id"]
        self.assertEqual(result.json(), {"status": "answered", "answer": self.claim["text"] + " [1]",
                                        "citations": [{"ref": 1, **citation, "page_end": None}], "pictures": [],
                                        "statements": [{"text": self.claim["text"], "ref": 1, "part": "answer"}],
                                        "withheld": None})
        self.assertNotIn("evidence", result.text)

    def test_only_supported_picture_types_are_served(self):
        pictures = Mock()
        pictures.read.return_value = b"synthetic"
        client = self.api(pictures=pictures)
        for mime in ("image/png ", "image/webp", "image/jpeg"):
            pictures.type = mime
            shown = client.get("/picture", params={"name": "T1"})
            self.assertEqual(shown.headers["content-type"], mime.strip())
        for mime in ("text/html", "image/svg+xml", None):
            pictures.type = mime
            self.assertEqual(client.get("/picture", params={"name": "T1"}).status_code, 503)

    def test_pictures_come_from_the_file_by_name_and_only_with_an_answer(self):
        from tools.apex_figures import pack, Pictures
        self.assertEqual(self.client.get("/picture", params={"name": "T1"}).status_code, 404)
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "pictures.bin"
            path.write_bytes(pack("Synthetic library", [("T1", "5", b"a picture", 8, 6), ("T9", "9", b"another", 8, 6)]))
            client = self.api(pictures=Pictures(path))
            self.assertEqual(client.post("/ask", json={"question": "amber"}).json()["pictures"],
                             [{"ref": 1, "name": "T1", "page": "5", "number": 0}])
            shown = client.get("/picture", params={"name": "T1", "number": 0})
            self.assertEqual((shown.content, shown.headers["content-type"], shown.headers["cache-control"]),
                             (b"a picture", "image/webp", "no-store"))
            for name, number in (("T1", 1), ("T1", -1), ("T2", 0), (str(path), 0), ("../pictures.bin", 0)):
                refused = client.get("/picture", params={"name": name, "number": number})
                self.assertEqual((refused.status_code, refused.json()), (404, {"detail": "No such picture"}))
            path.write_bytes(path.read_bytes().replace(b"a picture", b"a pictura"))
            self.assertEqual(client.get("/picture", params={"name": "T1"}).status_code, 503)
            self.model.draft.return_value = {"claims": []}
            self.assertEqual(client.post("/ask", json={"question": "amber"}).json()["pictures"], [])
        self.model.verify.assert_called_once()

    def test_hybrid_and_reranking(self):
        encoder = Mock(return_value=[-1, 0])
        rerank = Mock(return_value=[0, 1])
        self.model.draft.return_value = {"claims": [
            {"ref": 1, "text": "The chart shows a comparison.", "evidence": self.chunks[2].text},
            {**self.claim, "ref": 2}, {**self.claim, "ref": 2}]}
        response = self.api(encode=encoder, rerank=rerank).post("/ask", json={"question": "amber"})
        body = response.json()
        self.assertEqual([c["content_type"] for c in body["citations"]], ["figure", "table"])
        self.assertEqual(body["citations"][0]["figure_id"], self.chunks[2].figure_id)
        encoder.assert_called_once_with("amber")
        rerank.assert_called_once()
        self.assertTrue(body["answer"].endswith("[2]"))

    def test_abstain(self):
        def check(query):
            result = self.client.post("/ask", json={"question": query})
            self.assertEqual(result.status_code, 200)
            self.assertEqual(result.json()["status"], "insufficient_evidence")
            self.assertEqual(result.json()["citations"], [])
            self.assertNotIn(self.claim["text"], result.text)

        check("no_matching_token")
        self.model.draft.assert_not_called()
        for claims in ([], [dict(self.claim, ref=2)], [dict(self.claim, evidence="absent")],
                       [self.claim, dict(self.claim, ref=9)], [dict(self.claim, text="fake [9]")], [dict(self.claim, text="Amber is three.”}, {")],
                       [dict(self.claim, text=self.chunks[1].text)]):
            self.model.draft.return_value = {"claims": claims}
            check("amber")
        self.model.verify.assert_not_called()
        self.model.draft.return_value = {"claims": [self.claim]}
        self.model.verify.return_value = {"supported": False}
        check("amber")

    def test_unsupported_numbers_and_verbatim_passages_are_withheld(self):
        for question, claim in (
            ("amber", dict(self.claim, text="The count is 99.")),
            ("amber", dict(self.claim, text="amber | 3")),
            ("agent", {"text": " ".join(self.chunks[0].text.split()[:9]),
                       "ref": 1, "evidence": self.chunks[0].text[:80]}),
        ):
            with self.subTest(question=question):
                self.model.draft.return_value = {"claims": [claim]}
                response = self.client.post("/ask", json={"question": question})
                self.assertEqual(response.json()["status"], "insufficient_evidence")
        self.model.verify.assert_not_called()

    def test_a_claim_that_turns_its_source_round_is_withheld_even_if_the_model_approves(self):
        """Invented drugs and values. The simulated model passes everything, so only the server's checks can refuse."""
        passages = ["Amberolol is contraindicated in lantern block. Give it at a dose of 5 mg daily.",
                    "Surgery is advised once the harbor gradient is \u226540 mm Hg in lantern disease.",
                    "Violetpril did not improve survival in lantern disease."]
        self.index = HybridIndex([replace(self.chunks[0], id=str(i), page=i + 1, text=t) for i, t in enumerate(passages)])
        client = self.api()
        for why, ref, evidence, text, fine in (
                ("as printed", 1, "Amberolol is contraindicated in lantern block.", "Avoid amberolol when lantern block is present.", True),
                ("reversed advice", 1, "Amberolol is contraindicated in lantern block.", "Amberolol is recommended for lantern block.", False),
                ("dose", 1, "Give it at a dose of 5 mg daily.", "The daily dose is 5 mg.", True),
                ("another dose", 1, "Give it at a dose of 5 mg daily.", "The daily dose is 50 mg.", False),
                ("wrong unit", 1, "Give it at a dose of 5 mg daily.", "The daily dose is 5 g.", False),
                ("threshold", 2, "the harbor gradient is \u226540 mm Hg", "The gradient should be at least 40 mm Hg.", True),
                ("threshold turned round", 2, "the harbor gradient is \u226540 mm Hg", "The gradient should be below 40 mm Hg.", False),
                ("negation", 3, "Violetpril did not improve survival", "Survival was not better with violetpril.", True),
                ("negation dropped", 3, "Violetpril did not improve survival", "Violetpril improves survival.", False),
                ("another drug", 3, "Violetpril did not improve survival", "Survival was not better with amberolol.", False),
                ("another passage", 2, "Violetpril did not improve survival", "Survival was not better with violetpril.", False)):
            with self.subTest(why):
                hits = self.index.search("lantern")
                at = next(n for n, hit in enumerate(hits, 1) if hit.page == ref)
                self.model.draft.return_value = {"claims": [{"ref": at, "evidence": evidence, "text": text}]}
                body = client.post("/ask", json={"question": "lantern"}).json()
                self.assertEqual((body["status"], body["withheld"]),
                                 ("answered", None) if fine else ("insufficient_evidence", "failed_check"))
                self.assertEqual([c["page"] for c in body["citations"]], [ref] if fine else [])

    def test_the_reason_for_no_answer_and_the_parts_of_an_answer(self):
        ask = lambda question: self.client.post("/ask", json={"question": question}).json()
        self.assertEqual(ask("no_matching_token")["withheld"], "no_evidence")
        amber = dict(return_value={"claims": [self.claim]})
        with patch.object(self.model, "draft", **amber) as draft, patch.object(HybridIndex, "search", return_value=self.index.search("amber")):
            for question in ("What is the dose?", "Is it safe?", "normal values", "What about the other one?", "And what about in children?", "Which one is better?",
                             "And after surgery?", "What if it gets worse?", "What was the result?", "Do the guidelines agree?", "What is the target?",
                             "What if it comes back?", "Is it hereditary?", "Is this hereditary?", "Is that dangerous?", "This is dangerous?", "And that was dangerous?", "Can they be taken together?", "Why not the other one?"):
                with self.subTest(question):
                    self.assertEqual(ask(question)["withheld"], "no_evidence")
            draft.assert_not_called()
            for question in ("Is amber better than violet in children?", "When is surgery needed for amber?", "Does it help to give amber with violet?", "Is amber hereditary?", "Is this amber count normal in violet?", "What is the count that is given for amber?"):
                self.assertEqual(ask(question)["status"], "answered")
            draft.reset_mock()
            # A trial that no passage names is not answered from one with a like name.
            for name, printed, called in (("LANTERN-HEART-9", "", 0), ("LANTERN-HEART-9", " LANTERN-HF", 0),
                                          ("LANTERN-HF", " LANTERN\u2013HF", 1), ("LANTERN-ELDERLY", " the LANTERN trial", 1),
                                          ("LANTERN-HF9", " LANTERN-HF 9", 2), ("LANTERN-HF", " LANTERN-HF9", 2), ("NSTE-ACS", "", 3)):
                named = [replace(self.chunks[0], text=self.chunks[0].text + printed)]
                with self.subTest(name, printed=printed), patch.object(HybridIndex, "search", return_value=named):
                    ask(f"amber in the {name} trial")
                    self.assertEqual(draft.call_count, called)
        self.model.draft.return_value = {"claims": []}
        self.assertEqual(ask("amber")["withheld"], "not_answered")
        self.model.draft.return_value = {"claims": [self.claim, dict(self.claim, text="Amber holds three.")]}
        self.assertEqual([(s["part"], s["ref"]) for s in ask("amber")["statements"]], [("answer", 1), ("explanation", 1)])
        self.model.verify.return_value = {"supported": False}
        body = ask("amber")
        self.assertEqual((body["withheld"], body["statements"]), ("failed_check", []))

    def test_other_words_widen_the_search_and_never_reach_the_model(self):
        self.assertEqual(self.client.post("/ask", json={"question": "ochre"}).json()["withheld"], "no_evidence")
        body = self.api(widen=lambda q: [("amber", 1.0)]).post("/ask", json={"question": "ochre?"}).json()
        self.assertEqual(self.model.draft.call_args.args[0], "ochre?")
        self.assertNotEqual(body["withheld"], "no_evidence")

    def test_one_bad_claim_of_two_withholds_the_answer(self):
        self.model.draft.return_value = {"claims": [self.claim, dict(self.claim, evidence="amber is 3")]}
        self.assertEqual(self.client.post("/ask", json={"question": "amber"}).json()["status"], "insufficient_evidence")
        self.model.verify.assert_not_called()

    def test_a_refused_draft_gets_one_more_try_under_the_same_checks(self):
        bad, ask = dict(self.claim, text="Amber has 99."), lambda: self.client.post("/ask", json={"question": "amber"}).json()
        self.model.draft.return_value = {"claims": [bad]}
        self.model.redraft.return_value = {"claims": [self.claim]}
        self.assertEqual(ask()["status"], "answered")
        self.assertEqual(list(self.model.redraft.call_args.args[3].values()), ["a number in text is missing from its evidence"])
        self.assertEqual(self.model.redraft.call_count, 1)
        for second, why in (([bad], "failed_check"), ([], "not_answered")):
            self.model.redraft.reset_mock()
            self.model.redraft.return_value = {"claims": second}
            self.assertEqual(ask()["withheld"], why)
            self.assertEqual(self.model.redraft.call_count, 1)

    def test_evidence_may_differ_only_in_line_breaks_and_divided_words(self):
        text = "The re\xad\nsult of lan\xadtern\ncounts was -1.5% in seven harbors."
        hit = replace(self.chunks[0], text=text)
        claim = lambda evidence, words: Claim(ref=1, evidence=evidence, text=words)
        for evidence, words, fine in (
                ("The result of lantern counts was -1.5%", "Lanterns fell by -1.5%.", True),
                ("result of lantern counts", "Lanterns were counted.", True),
                ("The result of copper counts", "Lanterns were counted.", False),
                ("The result of lantern counts.", "Lanterns were counted.", True),
                ("counts was -1.5", "Lanterns fell by -1.5.", False),
                ("5% in seven harbors", "Harbors had 5%.", False),
                ("in seven harbors", "Harbors had -1.5%.", False)):
            with self.subTest(evidence=evidence):
                self.assertEqual(_problem("lantern", claim(evidence, words), [hit]) is None, fine)

    def test_a_year_that_no_passage_holds_is_not_answered(self):
        ask = lambda question: self.client.post("/ask", json={"question": question}).json()["status"]
        self.assertEqual(ask("What was the count for amber in 2031?"), "insufficient_evidence")
        self.model.draft.assert_not_called()
        self.assertEqual(ask("What was the count for amber among 20311 harbors?"), "answered")
        for amount in ("2000 mL", "1950mg", "2000 %", "1960 patients"):
            self.assertEqual(ask(f"What was the count for amber after {amount}?"), "answered", amount)
        self.assertEqual(ask("What was the count for amber in the 2031 guideline?"), "insufficient_evidence")

    def test_a_table_claim_stands_on_its_own_row(self):
        table = replace(self.chunks[1], section="Lanterns", text="TABLE 7 Weekly harbor totals\n| color | morning |\n"
                        "| amber | 3 |\n| violet | 9 |\n| pale amber | 4 |")
        for question, text, evidence, fine in (
                ("What is the morning total for violet?", "The morning total for violet is 9.", "| violet | 9 |", True),
                ("What is the morning total for violet?", "The morning total for violet is 3.", "| amber | 3 |", False),
                ("Compare amber and violet", "Both amber and violet are 3.", "| amber | 3 |", False),
                ("What is the evening total for amber?", "The evening total for amber is 3.", "| amber | 3 |", False),
                ("What is the morning total for amber?", "Amber has 9.", "| amber | 3 |\n| violet | 9 |", False)):
            with self.subTest(question=question, text=text):
                claim = Claim(ref=1, evidence=evidence, text=text)
                self.assertEqual(_problem(question, claim, [table]) is None, fine)

    def test_a_number_does_not_cross_into_an_empty_column(self):
        def fine(rows, column, value):
            text = "\n".join(("TABLE 7 | Harbor doses", "Invented values", *rows))
            return _problem(f"What is the {column} dose for amber?",
                            Claim(ref=1, evidence=rows[-1], text=f"The {column} dose for amber is {value}."),
                            [replace(self.chunks[1], section="Lanterns", text=text)]) is None
        two, three = "AGENT | MORNING | EVENING", "AGENT | MORNING | NOON | EVENING"
        # Nothing, a dash or words stand where the claim says. The number is the other column's.
        for empty in ("", "-", "\u2014", "NA", "by weight"):
            with self.subTest(empty=empty):
                self.assertFalse(fine((two, f"amber | {empty} | 50 mg"), "morning", "50 mg"))
        self.assertTrue(fine((two, "amber |  | 50 mg"), "evening", "50 mg"))
        # A blank last cell is only a closing pipe, with or without markdown's outer pipes.
        for row in ("amber | 20 mg |", "| amber | 20 mg |  |"):
            with self.subTest(row):
                self.assertFalse(fine((two, row), "evening", "20 mg"))
                self.assertTrue(fine((two, row), "morning", "20 mg"))
        # Two filled columns and the blank one asked for.
        self.assertFalse(fine((three, "amber |  | 7 mg | 12 mg"), "morning", "12 mg"))
        self.assertTrue(fine((three, "amber |  | 7 mg | 12 mg"), "evening", "12 mg"))
        # A column of words can be named together with its own words.
        text = "TABLE 7 | Harbor doses\nInvented values\nAGENT | SIGNAL | DOSE\namber | lantern | 50 mg"
        self.assertIsNone(_problem("What is the signal of amber 50 mg?",
                                   Claim(ref=1, evidence="amber | lantern | 50 mg", text="The signal of amber 50 mg is a lantern."),
                                   [replace(self.chunks[1], section="Lanterns", text=text)]))

    def test_column_names_on_the_title_line_are_still_read(self):
        def fine(rows, column, value):
            return _problem(f"What is the {column} dose for amber?", Claim(ref=1, evidence=rows[1], text=f"The {column} dose for amber is {value}."),
                            [replace(self.chunks[1], section="Dose", text="\n".join(rows))]) is None
        one = ("Table 7.1 | Morning | Noon | Evening", "Amber | 5 mg |  |", "Blue | 2 mg | 3 mg |")
        self.assertTrue(fine(one, "morning", "5 mg"))
        for column in ("noon", "evening"):
            with self.subTest(column):
                self.assertFalse(fine(one, column, "5 mg"))
        two = ("Table 7.1 | Morning | Noon", "Amber | 5 mg | 9 mg")
        for column, value, right in (("morning", "5 mg", True), ("noon", "9 mg", True), ("morning", "9 mg", False), ("noon", "5 mg", False)):
            with self.subTest(column, value=value):
                self.assertEqual(fine(two, column, value), right)

    def test_a_claim_that_also_names_an_empty_column_is_withheld(self):
        def fine(text, row, ask="What are the counts for amber?"):
            hit = replace(self.chunks[1], section="Lanterns", text=f"TABLE 7 | Harbor counts\nCOLOR | MORNING | NOON | EVENING\n{row}\nViolet | 1 | 2 | 3")
            return _problem(ask, Claim(ref=1, evidence=row, text=text), [hit]) is None
        for empty in ("", "-", "\u2014", "NA"):
            with self.subTest(empty):
                self.assertFalse(fine("The noon and evening counts for amber are 50.", f"Amber | 3 | {empty} | 50"))
        self.assertTrue(fine("The morning and evening counts for amber are 3 and 50.", "Amber | 3 |  | 50"))
        self.assertTrue(fine("The evening count for amber is 50.", "Amber | 3 |  | 50"))

    def test_a_last_pipe_that_can_be_read_two_ways_moves_no_column(self):
        def fine(rows, column, value, row=0):
            text = "\n".join(("TABLE 7 | Harbor doses", "Invented values", *rows))
            return _problem(f"What is the {column} dose for amber?", Claim(ref=1, evidence=rows[1 + row], text=f"The {column} dose for amber is {value}."),
                            [replace(self.chunks[1], section="Lanterns", text=text)]) is None
        # Three headings over a row that is closed by a pipe: 30 mg is the evening's, and must not become the morning's.
        for heading in ("AGENT | MORNING | EVENING", "MORNING | EVENING"):
            for column, value in (("morning", "30 mg"), ("evening", "20 mg")):
                with self.subTest(heading, column=column):
                    self.assertFalse(fine((heading, "amber | 20 mg | 30 mg |"), column, value))
        # The heading can lack the cell above the names. Another row that fills the last column says that this one is empty.
        short = ("MORNING | EVENING", "amber | 20 mg |", "violet | 7 mg | 9 mg")
        self.assertTrue(fine(short, "morning", "20 mg"))
        self.assertFalse(fine(short, "evening", "20 mg"))
        # Where heading and row are both closed there is no doubt.
        closed = ("AGENT | MORNING | EVENING |", "amber | 20 mg | 30 mg |")
        for column, value, right in (("morning", "20 mg", True), ("evening", "30 mg", True), ("morning", "30 mg", False), ("evening", "20 mg", False)):
            with self.subTest(column, value=value):
                self.assertEqual(fine(closed, column, value), right)

    def test_a_table_value_stands_in_its_column_and_part(self):
        def fine(text, question, claim, row):
            return _problem(question, Claim(ref=1, evidence=row, text=claim), [replace(self.chunks[1], section="Lanterns", text=text)]) is None
        harbor = ("TABLE 7 | Harbor counts\nand their spread\nCOLOR | MORNING (%) | EVENING (%)\nAmber | 3 | 5\nViolet | 7 | 9")
        ask = "What is the evening count for amber?"
        self.assertTrue(fine(harbor, ask, "The evening count for amber is 5%.", "Amber | 3 | 5"))
        for claim, row in (("The evening count for amber is 3%.", "Amber | 3 | 5"), ("The evening count for amber is 9%.", "Violet | 7 | 9"),
                           ("The evening count for amber is 6%.", "Amber | 3 | 5")):
            with self.subTest(claim):
                self.assertFalse(fine(harbor, ask, claim, row))
        # The heading row can lack the cell above the names. Where it fits no row, a claim that names a column is withheld.
        self.assertTrue(fine("TABLE 7 | Harbor counts\nMORNING | EVENING\nAmber | 3 | 5", ask, "The evening count for amber is 5.", "Amber | 3 | 5"))
        self.assertFalse(fine("TABLE 7 | Harbor counts\nMORNING | EVENING\nAmber | 3 | 5", ask, "The evening count for amber is 3.", "Amber | 3 | 5"))
        self.assertFalse(fine("TABLE 7 | Harbor counts\nMORNING | EVENING\nAmber | 3 | 5 | 6", ask, "The evening count for amber is 5.", "Amber | 3 | 5 | 6"))
        # Two columns in one claim keep their own values.
        both, counts = "What are the morning and evening counts for amber?", "TABLE 7 | Harbor counts\nCOLOR | MORNING | EVENING\nAmber | 3 | 5"
        for claim, right in (("The amber count is 3 in the morning and 5 in the evening.", True), ("The amber count is 5 in the morning and 3 in the evening.", False),
                             ("The evening count for amber is 5 and the morning count is 3.", True), ("The evening count for amber is 3 and the morning count is 5.", False),
                             ("The counts for amber are 3 and 5.", True), ("The counts for amber are 5 and 3.", False), ("Compared with the evening, the morning count for amber is 3.", True),
                             ("The evening count for amber is 3.", False), ("Compared with the evening, the morning count for amber is 5.", False), ("The evening count for amber is 5.", True)):
            with self.subTest(claim):
                self.assertEqual(fine(counts, both, claim, "Amber | 3 | 5"), right)
        # A heading in per cent is for its own column only.
        change = "TABLE 7 | Harbor counts\nCOLOR | COUNT | CHANGE (%)\nAmber | 50 | 20"
        for ask, claim, right in (("What is the count for amber?", "The count for amber is 50%.", False), ("What is the count for amber?", "The count for amber is 50.", True),
                                  ("What is the change for amber?", "The change for amber is 20%.", True)):
            with self.subTest(claim):
                self.assertEqual(fine(change, ask, claim, "Amber | 50 | 20"), right)
        # A score and its short form can have a row of one name.
        score = "TABLE 8 | Lantern score\nand short lantern score\nLANTERN CRITERIA\nAmber | +30\nViolet | +20\nSHORT LANTERN CRITERIA\nAmber | +1\nViolet | +1"
        for ask, points, row in (("How many points has amber in the lantern score?", 30, 1), ("How many points has amber in the short lantern score?", 1, 30)):
            with self.subTest(ask):
                self.assertTrue(fine(score, ask, f"Amber has {points} points in the score.", f"Amber | +{points}"))
                self.assertFalse(fine(score, ask, f"Amber has {row} points in the score.", f"Amber | +{row}"))
        # A heading in capitals can hold a figure, and a word can stand there in another form.
        ratio = "TABLE 9 | Lantern findings\nLANTERN FINDING | AMBER REDUCTION (95% CI WHERE KNOWN)\nNew violet | 5.7\nOld violet | 6.3"
        self.assertTrue(fine(ratio, "How much must amber be reduced for old violet?", "Amber must be reduced by 6.3 for old violet.", "Old violet | 6.3"))
        self.assertFalse(fine(ratio, "How much must amber be reduced for old violet?", "Amber must be reduced by 5.7 for old violet.", "New violet | 5.7"))
        # The figures of a name are no values, but only where the question has the name.
        genes = "TABLE 9 | Lantern genes\nTYPE | GENE | CUT (%)\nAmber *3/*3 | LAN2 | 76\nViolet | COL3 | 40"
        self.assertTrue(fine(genes, "What is the cut for amber *3/*3 with LAN2?", "The cut for amber *3/*3 with LAN2 is 76%.", "Amber *3/*3 | LAN2 | 76"))
        self.assertFalse(fine(genes, "What is the gene for amber?", "The gene for amber is COL3.", "Amber *3/*3 | LAN2 | 76"))

    def test_a_dose_heading_over_the_names_belongs_to_the_gap_beside_it(self):
        text = "TABLE 8 | Drugs for lantern fever\nINITIATING DOSE |  | MAXIMAL DOSE\nAmber | 3 mg twice | 25 mg twice\nViolet | 5 mg twice daily | 40 mg twice daily"
        ask = "What starting and target doses are listed for amber?"
        for claim, right in (("The starting dose for amber is 3 mg twice daily.", True), ("The starting dose for amber is 25 mg twice daily.", False),
                             ("The maximum dose for amber is 25 mg twice daily.", True), ("The maximum dose for amber is 3 mg twice daily.", False),
                             ("The initial dose of amber is 3 mg twice and the maximal dose is 25 mg twice.", True),
                             ("The initial dose of amber is 25 mg twice and the maximal dose is 3 mg twice.", False),
                             ("The starting dose for amber is 5 mg twice daily.", False)):
            with self.subTest(claim):
                table = replace(self.chunks[1], section="Lanterns", text=text)
                self.assertEqual(_problem(ask, Claim(ref=1, evidence="Amber | 3 mg twice | 25 mg twice", text=claim), [table]) is None, right)

    def test_a_recommendation_is_told_by_its_sentence_and_not_by_its_class(self):
        first = "In young patients with fast lantern fever, harbor surgery is useful as first-line therapy."
        never = "In patients with old lantern fever, harbor surgery should not be performed at any age."
        table = replace(self.chunks[1], section="Lanterns", text="TABLE 9 | Advice on harbor surgery\nCOR | LOE | RECOMMENDATIONS\n1 | A | 1. In patients "
                        f"with slow lantern fever, harbor surgery is useful after amber has failed.\n1 | B | 2. {first}\n3 | B | 3. {never}")
        for claim, evidence, right in (("Harbor surgery is useful as first-line therapy in young patients with fast lantern fever.", first, True),
                                       ("Harbor surgery is not useful in fast lantern fever.", first, False),
                                       ("Harbor surgery should not be performed in old lantern fever.", never, True),
                                       ("Harbor surgery is useful in old lantern fever.", never, False)):
            with self.subTest(claim):
                self.assertEqual(_problem("When is harbor surgery considered early for lantern fever?", Claim(ref=1, evidence=evidence, text=claim), [table]) is None, right)

        # The same sentence in two parts of a table still has to be told by its part.
        rows = "1 | count of harbor lanterns lit on a calm and dark night | {}"
        parts = replace(table, text="TABLE 9 | Lantern points\nCOR | FINDING | POINTS\nSLOW SCORE\n" + rows.format(3) + "\nFAST SCORE\n" + rows.format(7))
        for points, right in ((3, True), (7, False)):
            with self.subTest(points):
                claim = Claim(ref=1, evidence=rows.format(points), text=f"In the slow score, the points for lanterns lit on a dark night are {points}.")
                self.assertEqual(_problem("How many points are lanterns lit on a dark night in the slow score?", claim, [parts]) is None, right)

    def test_a_list_is_about_its_title(self):
        table = replace(self.chunks[1], section="Harbors", text="TABLE 6 | Common long-term problems after repaired\nlantern harbor\nAmber overload\nViolet leak\nGreen fever")
        ask, quoted = "What late problems follow repair of lantern harbor?", "Amber overload\nViolet leak"
        for question, claim, right in ((ask, "Common problems include amber overload and violet leak.", True), (ask, "Common problems include blue leak.", False),
                                       (ask, "Common problems include green fever.", False), (ask, "Common problems do not include violet leak.", False),
                                       ("What late problems follow repair of copper harbor?", "Common problems include violet leak.", False)):
            with self.subTest(claim, question=question):
                self.assertEqual(_problem(question, Claim(ref=1, evidence=quoted, text=claim), [table]) is None, right)
        # With a title of one line, the second line is an entry. Its words are no title, and no two entries make a third.
        short = replace(table, text="TABLE 6 | Common problems after repaired lantern harbor\nAmber overload\nViolet leak\nGreen fever")
        for claim, evidence, right in (("Common problems include violet leak.", "Violet leak", True), ("Common problems include violet overload.", "Violet leak", False),
                                       ("Common problems include amber overload and violet leak.", "Violet leak", False),
                                       ("Common problems include violet overload.", quoted, False), ("Common problems include amber leak and violet overload.", quoted, False),
                                       ("Common problems include amber overload and violet leak.", quoted, True)):
            with self.subTest(claim, evidence=evidence):
                self.assertEqual(_problem("What problems follow repair of lantern harbor?", Claim(ref=1, evidence=evidence, text=claim), [short]) is None, right)
        # Signs are no causes, and early is not late.
        for title, question, claim, right in (("Signs of lantern fever", "What causes lantern fever?", "Causes include violet leak.", False),
                                              ("Signs of lantern fever", "What are the signs of lantern fever?", "Signs include violet leak.", True),
                                              ("Early problems of lantern harbor", "What late problems has lantern harbor?", "Problems include violet leak.", False),
                                              ("Long-term problems of lantern harbor", "What late problems has lantern harbor?", "Problems include violet leak.", True)):
            with self.subTest(title, claim=claim):
                held = replace(table, text=f"TABLE 6 | {title}\nAmber overload\nViolet leak\nGreen fever")
                self.assertEqual(_problem(question, Claim(ref=1, evidence="Violet leak", text=claim), [held]) is None, right)

    def test_an_answer_that_contradicts_itself_or_has_no_value_is_withheld(self):
        """Each claim stands in its passage, and the simulated model approves both."""
        text = "Amber noise becomes louder in the harbor squat of calm patients. Green noise grows with a tight grip, and amber noise, which is softer with this maneuver, does not. In the harbor squat, amber noise gets softer when tired."
        self.index = HybridIndex([replace(self.chunks[0], text=text)])
        client, ask = self.api(), "How does the harbor squat change amber noise?"
        up = {"ref": 1, "evidence": "Amber noise becomes louder in the harbor squat", "text": "The harbor squat makes amber noise louder."}
        down = {"ref": 1, "evidence": "In the harbor squat, amber noise gets softer", "text": "The harbor squat makes amber noise softer."}
        grip = {"ref": 1, "evidence": "amber noise, which is softer with this maneuver", "text": "The harbor squat makes amber noise softer."}
        for claims, question, status in (([up], ask, "answered"), ([down], ask, "answered"), ([up, down], ask, "insufficient_evidence"), ([grip], ask, "insufficient_evidence"),
                                         ([up], "What is the normal rate of amber noise in the harbor squat?", "insufficient_evidence")):
            with self.subTest(claims=claims, question=question):
                self.model.draft.return_value = self.model.redraft.return_value = {"claims": claims}
                self.assertEqual(client.post("/ask", json={"question": question}).json()["status"], status)

    def test_a_dose_is_for_the_illness_that_the_question_names(self):
        hits = [replace(self.chunks[0], section="Harbor fever", text="Amber is given at 50 mg once daily. Amber lowers a fever.")]
        def problem(question, text, evidence="Amber is given at 50 mg once daily."):
            return _problem(question, Claim(ref=1, evidence=evidence, text=text), hits)
        self.assertIn("another use", problem("What is the amber dose for a child with an ear infection?", "The amber dose is 50 mg once daily."))
        for question, text, *evidence in (("What is the amber dose for a child with harbor fever?", "The amber dose is 50 mg once daily."), ("What is the amber dose?", "The amber dose is 50 mg once daily."),
                                          ("Does a dose of amber help in ear infection?", "Amber brings a fever down.", "Amber lowers a fever.")):
            self.assertIsNone(problem(question, text, *evidence))
        # The illness has to stand with the dose, not elsewhere in the passage.
        hits = [replace(self.chunks[0], section="Doses", text="Amber is given at 50 mg once daily in harbor fever. For an ear infection, amber is given at 20 mg.")]
        first = "Amber is given at 50 mg once daily in harbor fever."
        self.assertIn("another use", problem("What is the amber dose for an ear infection?", "The amber dose is 50 mg once daily.", first))
        self.assertIsNone(problem("What is the amber dose for harbor fever?", "The amber dose is 50 mg once daily.", first))
        hits = [replace(self.chunks[1], section="Doses", text="TABLE 7 | Amber doses\nUSE | DOSE\nAmber, harbor fever | 50 mg\nAmber, ear infection | 20 mg")]
        for dose, refused in ((50, True), (20, False)):
            row = f"Amber, {'harbor fever' if refused else 'ear infection'} | {dose} mg"
            for said in (f"{dose} mg", {50: "fifty", 20: "twenty"}[dose] + " milligrams"):
                for evidence in (row, "Amber, harbor fever | 50 mg\nAmber, ear infection | 20 mg"):
                    with self.subTest(said, evidence=evidence):
                        self.assertEqual("another use" in str(problem("What is the amber dose for an ear infection?", f"The amber dose is {said}.", evidence)), refused)

    def test_a_repeated_number_keeps_the_unit_of_its_row(self):
        def fine(rows, text, evidence=None, ask="What is the amber dose for an ear infection?", head="TABLE 7 | Amber doses\nUSE | DOSE"):
            hit = replace(self.chunks[1], section="Doses", text="\n".join([head, *rows]))
            return _problem(ask, Claim(ref=1, evidence=evidence or "\n".join(rows), text=text), [hit]) is None
        fever, ear = "Amber, harbor fever | 50 mg", "Amber, ear infection | 50 mcg"
        for rows in ((fever, ear), (ear, fever)):
            for evidence in (None, ear):
                for dose, right in (("50 mcg", True), ("50 micrograms", True), ("fifty micrograms", True), ("50 mg", False), ("fifty milligrams", False), ("50 mcg/kg", False)):
                    with self.subTest(dose, rows=rows, evidence=evidence):
                        self.assertEqual(fine(rows, f"The amber dose is {dose}.", evidence), right)
        # A range has its unit once, and a column can have it in its heading.
        self.assertTrue(fine((fever, "Amber, ear infection | 50\u2013100 mcg"), "The amber dose is 50 to 100 mcg."))
        self.assertFalse(fine((fever, "Amber, ear infection | 50\u2013100 mcg"), "The amber dose is 50 mg."))
        headed = dict(head="TABLE 7 | Amber doses\nUSE | DOSE (mcg)")
        self.assertTrue(fine(("Amber, harbor fever | 40", "Amber, ear infection | 50"), "The amber dose is 50 mcg.", **headed))
        self.assertFalse(fine(("Amber, harbor fever | 40", "Amber, ear infection | 50"), "The amber dose is 50 mg.", **headed))
        # Without an illness, the row that names the subject has to have the unit too.
        for dose, right in (("50 mcg", True), ("50 mg", False)):
            with self.subTest(dose):
                self.assertEqual(fine(("Amber | 50 mcg", "Violet | 50 mg"), f"The amber dose is {dose}.", ask="What is the dose of amber?"), right)

    def test_a_per_cent_sign_belongs_to_its_own_column(self):
        def fine(ask, text, row="Amber | 50 | 50", head="COLOR | COUNT | CHANGE (%)"):
            hit = replace(self.chunks[1], section="Lanterns", text=f"TABLE 7 | Harbor counts\n{head}\n{row}")
            return _problem(ask, Claim(ref=1, evidence=row, text=text), [hit]) is None
        count, change, both = "What is the count for amber?", "What is the change for amber?", "What are the count and change for amber?"
        for ask, text, right in ((count, "The count for amber is 50.", True), (count, "The count for amber is 50%.", False),
                                 (change, "The change for amber is 50%.", True), (change, "The change for amber is 50.", True),
                                 (both, "The count for amber is 50 and the change is 50%.", True), (both, "The change for amber is 50% and the count is 50.", True),
                                 (both, "The count for amber is 50% and the change is 50.", False), (both, "The change for amber is 50 and the count is 50%.", False)):
            with self.subTest(text):
                self.assertEqual(fine(ask, text), right)
        self.assertFalse(fine(count, "The count for amber is 50%.", head="COLOR | CHANGE (%) | COUNT"))
        self.assertTrue(fine(count, "The count for amber is 50%.", head="COLOR | COUNT (%) | CHANGE (%)"))
        # The question can name the column. Where neither does, 50 could be either.
        self.assertTrue(fine(change, "Amber had 50%."))
        self.assertFalse(fine(count, "Amber had 50%."))
        self.assertFalse(fine("What does the table give for amber?", "Amber had 50%."))
        # Names and values in a list pair in their order, and a value can come before its name.
        for text, right in (("The count and change for amber are 50 and 50%, respectively.", True), ("The count and change for amber are 50% and 50, respectively.", False),
                            ("The change and count for amber are 50% and 50.", True), ("The change and count for amber are 50 and 50%.", False),
                            ("Amber had 50 for the count and 50% for the change.", True), ("Amber had 50 for the change and 50% for the count.", False),
                            ("Amber had 50% for the count and 50 for the change.", False), ("The count and change for amber are 50%.", False)):
            with self.subTest(text):
                self.assertEqual(fine(both, text), right)
        # A per cent in the title is the unit of every column where it stands alone, and of none where it is a figure.
        titled = lambda title, text: _problem(count, Claim(ref=1, evidence="Amber | 50 | 50", text=text), [replace(
            self.chunks[1], section="Lanterns", text=f"TABLE 7 | {title}\nCOLOR | COUNT | CHANGE\nAmber | 50 | 50")]) is None
        self.assertTrue(titled("Harbor counts (%)", "The count for amber is 50%."))
        self.assertFalse(titled("Harbors above 50%", "The count for amber is 50%."))
        self.assertTrue(titled("Harbors above 50%", "The count for amber is 50."))
        # Another number leaves no doubt, and nothing more is asked of the claim. A title is not a heading of the columns under it.
        self.assertTrue(fine("What does the table give for amber?", "Amber had 20%.", row="Amber | 50 | 20"))
        self.assertTrue(fine("What is the harbor change for amber?", "The harbor change for amber is 20.", row="Amber | 20 | 50", head="COLOR | CHANGE | DEPTH"))
        # Where only the title names a thing, no column can be told to be it, and the first row is no heading.
        bare = replace(self.chunks[1], section="Lanterns", text="TABLE 7 | Harbor index\nAmber | 50 | 20\nViolet | 30 | 40")
        for value in (50, 20):
            self.assertIsNotNone(_problem("What is the index for amber?", Claim(ref=1, evidence="Amber | 50 | 20", text=f"The index for amber is {value}."), [bare]))

    def test_a_long_run_of_words_is_an_excerpt_even_across_claims(self):
        words = [f"word{n}" for n in range(COPY_WORDS + 4)]
        hit = replace(self.chunks[0], text=" ".join(words))
        claims = lambda *texts: [Claim(ref=1, evidence="word1", text=t) for t in texts]
        self.assertEqual(_copied(claims("Here " + " ".join(words[:COPY_WORDS - 1]) + " stop"), [hit]), set())
        self.assertEqual(_copied(claims("Here " + " ".join(words[:COPY_WORDS]) + " stop"), [hit]), {0})
        self.assertEqual(_copied(claims("Fine.", " ".join(words[:5]), " ".join(words[5:COPY_WORDS + 1])), [hit]),
                         {1, 2})

    def test_bad_model_schema_never_overrides_citation(self):
        for claim in (dict(self.claim, page=99), dict(self.claim, ref=True)):
            self.model.draft.return_value = {"claims": [claim]}
            result = self.client.post("/ask", json={"question": "amber"})
            self.assertEqual(result.json()["status"], "insufficient_evidence")
            self.assertEqual(result.json()["citations"], [])

    def test_input_and_provider_failures_are_redacted(self):
        for data in ({"question": "  "}, {"question": "x" * 2001}, {"question": "private", "url": "private"}):
            result = self.client.post("/ask", json=data)
            self.assertEqual(result.status_code, 422)
            self.assertNotIn("private", result.text)
        self.model.draft.side_effect = RuntimeError("private")
        for client in (self.client, self.api(encode=lambda q: [1])):
            result = client.post("/ask", json={"question": "amber"})
            self.assertEqual(result.status_code, 503)
            self.assertNotIn("private", result.text)
        self.assertEqual(self.client.post("/ask", headers={"host": "external.example"},
                                          json={"question": "amber"}).status_code, 400)

    def test_markdown_only_requires_verified_page_ranges(self):
        with tempfile.TemporaryDirectory() as d:
            md, review = Path(d) / "demo.md", Path(d) / "review.csv"
            md.write_text(self.chunks[0].text + "\n" + self.chunks[1].text)
            write_template(review, {"table": (2, 4)}, md.read_text())
            with self.assertRaises(IndexProblem):
                load_index(None, markdown=md, reviewed=review)
            review.write_text(review.read_text().replace(",2,4,,,,,,,", ",2,4,Synthetic,1,Point,5,table,T1,"))
            index = load_index(None, markdown=md, reviewed=review)
            self.assertEqual(index.dimensions, 0)
            self.assertEqual(index.search("agent"), [])
            result = self.api_from_index(index, "amber")
            self.assertEqual(result["citations"][0]["table_id"], "T1")
            self.assertEqual(result["citations"][0]["page"], 5)
            with self.assertRaises(IndexProblem):
                load_index(None, collection="wrong", markdown=md, reviewed=review)
            review.write_text(review.read_text().replace(",2,4,", ",2,5,"))
            with self.assertRaises(IndexProblem):
                load_index(None, markdown=md, reviewed=review)

    def api_from_index(self, index, question):
        with TestClient(create_app(index, self.model), base_url="http://localhost") as client:
            return client.post("/ask", json={"question": question}).json()

    def test_table_must_support_requested_subject_even_if_model_approves(self):
        for text in (self.chunks[1].text, self.chunks[1].text + "\n| violet | 9 |"):
            index = HybridIndex([replace(self.chunks[1], text=text)])
            for claim in ("The value for violet is 3.", "The value is 3."):
                self.model.draft.return_value = {"claims": [dict(self.claim, text=claim)]}
                result = self.api_from_index(index, "What count does the table list for violet?")
                self.assertEqual(result["status"], "insufficient_evidence")
                self.assertEqual(result["citations"], [])
        self.model.verify.assert_not_called()

    def test_table_cannot_take_number_from_a_different_row(self):
        table = replace(self.chunks[1], text=self.chunks[1].text + "\n| violet | 9 |")
        self.model.draft.return_value = {"claims": [
            dict(self.claim, text="The value for violet is 3.", evidence=table.text)]}
        self.assertEqual(self.api_from_index(HybridIndex([table]), "violet")["status"],
                         "insufficient_evidence")
        self.model.verify.assert_not_called()

    def test_evidence_cannot_slice_a_number(self):
        for token, evidence in ((".3", "3 |"), ("32", "amber | 3"), ("3.5", "amber | 3"), ("13", "3 |"),
                                ("1,3", "3 |"), ("−3", "3 |"), ("-3", "3 |"), ("3%", "amber | 3")):
            with self.subTest(token=token):
                index = HybridIndex([replace(self.chunks[0], text=f"amber | {token} |")])
                self.model.draft.return_value = {"claims": [
                    dict(self.claim, text="The result is 3.", evidence=evidence)]}
                self.assertEqual(self.api_from_index(index, "amber")["status"], "insufficient_evidence")
        self.model.verify.assert_not_called()

    def test_ollama_contract(self):
        requests = []
        def transport(req):
            self.assertEqual(req.url.host, "127.0.0.1")
            data = json.loads(req.content)
            if req.url.path == "/api/show":
                return httpx.Response(200, json={"details": {}})
            if req.url.path == "/api/embed":
                return httpx.Response(200, json={"embeddings": [[0, 1]]})
            requests.append(data)
            reply = {"claims": [self.claim]} if len(requests) == 1 else {"supported": True}
            return httpx.Response(200, json={"done": True, "done_reason": "stop",
                                  "message": {"content": json.dumps(reply)}})

        model = Ollama("local", transport=httpx.MockTransport(transport))
        self.assertEqual(model.embed("local", "amber"), [0, 1])
        with TestClient(create_app(self.index, model), base_url="http://localhost") as client:
            response = client.post("/ask", json={"question": "amber"})
        self.assertEqual(response.json()["status"], "answered")
        self.assertEqual(len(requests), 2)
        self.assertEqual(list(requests[0]["format"]["$defs"]["Claim"]["properties"]),
                         ["ref", "evidence", "text"])
        self.assertIn('{"claims":[]}', requests[0]["messages"][-1]["content"])
        # Rules and passages lead both requests alike, so the model reads them once.
        shared = [r["messages"][-1]["content"].split("\n\n")[0] for r in requests]
        self.assertEqual(shared[0], shared[1])
        self.assertEqual(len(json.loads(shared[0])["passages"]), 1)
        self.assertEqual(requests[0]["messages"][0], requests[1]["messages"][0])
        for body in requests:
            self.assertFalse(body["stream"])
            self.assertIn("properties", body["format"])
            self.assertIn("amber", body["messages"][-1]["content"])

    def test_the_panel_waits_as_long_as_the_three_requests_may_take(self):
        tools = Path(__file__).parents[1] / "tools"
        each, = re.findall(r"self\._client\((\d{2,})\)", (tools / "apex_api.py").read_text(encoding="utf-8"))
        wait, = re.findall(r"const WAIT=(\d+);", (tools / "apex_local.js").read_text(encoding="utf-8"))
        self.assertGreater(int(wait), 3 * int(each) * 1000)                    # draft, one more try, verify

    def test_ollama_is_told_why_a_draft_was_refused(self):
        asked = []
        def transport(req):
            if req.url.path == "/api/show":
                return httpx.Response(200, json={"details": {}})
            asked.append(json.loads(req.content)["messages"][-1]["content"])
            reply = [{"claims": [dict(self.claim, text="Amber has 99.")]}, {"claims": [self.claim]}, {"supported": True}][len(asked) - 1]
            return httpx.Response(200, json={"done": True, "done_reason": "stop", "message": {"content": json.dumps(reply)}})
        with TestClient(create_app(self.index, Ollama("local", transport=httpx.MockTransport(transport))),
                        base_url="http://localhost") as client:
            self.assertEqual(client.post("/ask", json={"question": "amber"}).json()["status"], "answered")
        task = json.loads(asked[1].split("\n")[-1])
        self.assertEqual([c["refused"] for c in task["claims"]], ["a number in text is missing from its evidence"])
        self.assertNotIn('"refused"', asked[2])

    def test_ollama_rejects_incomplete_and_tool_responses(self):
        for reason, tool_calls in (("length", []), ("stop", [{"fake": "tool"}])):
            def transport(req):
                if req.url.path == "/api/show":
                    return httpx.Response(200, json={"details": {}})
                return httpx.Response(200, json={"done": True, "done_reason": reason,
                    "message": {"content": '{"claims":[]}', "tool_calls": tool_calls}})

            model = Ollama("local", transport=httpx.MockTransport(transport))
            with self.assertRaises(ValueError):
                model.draft("amber", self.chunks)

    def test_reject_remote_model_before_sending_evidence(self):
        def transport(req):
            self.assertEqual(req.url.path, "/api/show")
            self.assertNotIn(b"amber", req.content)
            return httpx.Response(200, json={"remote_model": "remote"})
        model = Ollama("local", transport=httpx.MockTransport(transport))
        with self.assertRaises(ValueError):
            model.draft("amber", self.chunks)

    def test_reviewed_archive_only(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            archive = root / "test.zip"
            write_snapshot(archive, "synthetic", {}, 2, [
                (key, c.text, {"source": "synthetic"}, vector)
                for key, c, vector in zip(["a", "b"], self.chunks, [[1, 0], [0, 1]])])
            md, review = root / "book.md", root / "review.csv"
            md.write_text(self.chunks[0].text + "\n" + self.chunks[1].text)
            write_template(review, {"b": (2, 4)}, md.read_text())
            with self.assertRaises(IndexProblem):
                load_index(archive)
            with self.assertRaises(IndexProblem):
                load_index(archive, markdown=md, reviewed=review)
            review.write_text(review.read_text().replace(",2,4,,,,,,,", ",2,4,Synthetic,1,Point,5,table,T1,"))
            index = load_index(archive, markdown=md, reviewed=review)
            self.assertEqual(index.dimensions, 2)
            self.assertEqual([c.id for c in index.chunks], ["b"])
            with TestClient(create_app(index, self.model), base_url="http://localhost") as client:
                result = client.post("/ask", json={"question": "amber"})
                self.assertEqual(result.json()["citations"][0]["page"], 5)


class Signs(unittest.TestCase):
    """What the corrected text layer brings: comparators, raised figures and Greek letters."""

    def problem(self, passage, text, evidence):
        hit = replace(fixtures()[0], text=passage)
        return _problem("q", Claim(text=text, ref=1, evidence=evidence), [hit])

    def test_a_comparator_is_not_a_tag(self):
        self.assertIsNone(self.problem("Start when amber is <40%.", "Begin at amber <40%.", "amber is <40%"))
        for tag in ("<b>40%", "</p> 40%", "< img 40%", "40% [2]"):
            self.assertIn("brackets", self.problem("Start when amber is <40%.", tag, "amber is <40%"))

    def test_raised_figures_may_be_quoted_on_the_line(self):
        self.assertIsNone(self.problem("The Ca\u00b2\u207a store is 3 units.", "It is 3.", "Ca2+ store is 3 units"))
        self.assertIsNotNone(self.problem("The Ca\u00b2\u207a store is 3 units.", "It is 3.", "Ca3+ store is 3 units"))

