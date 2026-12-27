# Echo teaching media

Downloaded 2026-10-17. The ultrasound is the original image re-encoded as a progressive JPEG at quality
85 (December 2026), 117 KB down to 32 KB with no visible change; its pixels, size and orientation are
otherwise unchanged. It stays JPEG rather than WebP because iPadOS 13 Safari, the app's floor, does not
read WebP. The anatomical illustration is the 960-pixel thumbnail resized by Wikimedia; no other
changes were made.

- `four-chamber.jpg`: **Echocardiogram 4chambers.jpg**, Kjetil Lenes,
  public-domain dedication by the creator.
  [Source and dedication](https://commons.wikimedia.org/wiki/File:Echocardiogram_4chambers.jpg).
  This is a real ultrasound image, displayed with its original orientation.
- `plax.jpg`: **Heart lpla echo view.jpg**, Patrick J. Lynch, medical illustrator,
  and C. Carl Jaffe, MD, cardiologist.
  [Source](https://commons.wikimedia.org/wiki/File:Heart_lpla_echo_view.jpg),
  [Creative Commons Attribution 2.5](https://creativecommons.org/licenses/by/2.5/).
  This is an anatomical illustration, not a patient scan. Attribution is also
  displayed immediately below the image in Echo Studio.

The animated schematic and flowchart are original app graphics, separate from
these images. No ASE figure or owner's question-bank image is reproduced here.

- `trainer.jpg` is an original AI-generated rendering of a synthetic
  echocardiography training mannequin. It contains no patient data.

- `torso.bin` is the skin of the Simulator's patient: the chest and shoulders of
  the MakeHuman base mesh with its "caucasian-male-young" and average-weight
  muscle shape targets, cut out, scaled to centimetres and packed by
  `tools/echo-torso.js`. The [MakeHuman community](https://github.com/makehumancommunity/makehuman)
  releases these assets under
  [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). It is a drawn
  body, not a scan of a person. The probe, the couch, the leads and the heart are
  made by the app's own code.
