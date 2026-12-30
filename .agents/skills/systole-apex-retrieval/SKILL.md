---
name: systole-apex-retrieval
description: Measure or debug what Apex finds in Systole, in the textbook index or the notes search, with fixed questions and one change at a time. Use for recall, ranking, reranking, duplicate passages, abbreviations, negation or abstention.
---
# Measure what Apex finds

Read AGENTS.md and docs/APEX-WORKFLOW.md. Measuring belongs to gate 1. Changing retrieval belongs to gate 2 and needs its baseline.

1. Say which retriever. The textbook's is `HybridIndex` in tools/apex_rag.py, measured by tools/apex_evaluate.py on the owner's index and, once #910 is in master, on invented passages by `python -m tools.apex_benchmark`. The app's search over notes and the bank is src/core/ranker.js, held by tests/verify-apex-retrieval-pure.js. A result for one says nothing of the other.
2. Work on invented passages and questions here. The real index, its questions and any answer about it stay on the owner's computer. Give the owner the command from docs/APEX-RECOVERY.md, "Measure it", and take back only the counts it prints.
3. Fix the questions and the settings before searching. Choose settings on one file and report another. Never edit a question because a search missed it. Where two passages differ by a word, write the key so that only the right one matches: a loose key gives full marks to the wrong one.
4. To reproduce an error use the smallest library that shows it: two passages, and the one word, number or sign that tells them apart. Include the pair that must stay together and the pair that must stay separate.
5. Change one thing. Measure before and after by topic and kind, not only the total. Report what got worse, how often it abstains on questions with and without an answer, and the time.
6. Compare two reports only where the inputs' fingerprints match. A report without them is older: its `recall_at_k` is a hit rate. Report the commit, the settings, the command and which index and questions, by name or fingerprint. A small difference on few questions is not an improvement. Say how many questions changed.
7. Say what the result does not show. A right passage found is not a supported answer, and a supported answer is not a correct one.
