# TryGit walkthrough

[Watch the video](https://aamirhafeez.github.io/TryGit/start/trygit-demo.mp4) · [Try the example](https://aamirhafeez.github.io/TryGit/start/) · [Download the 22-second video](https://github.com/aamirHafeez/TryGit/releases/download/v0.2.0/trygit-demo.mp4) · [Social preview image](trygit-social.png)

The video has on-screen captions and no soundtrack. It uses the [gojq example](../tools/gojq/README.md#usage), captured browser states and the verifier output from a one-example project.

| Time | What happens |
| --- | --- |
| 0–4 s | The README shows a gojq filter that keeps numbers greater than 2. Its expected result is `[3,4,5]`. The **Try in browser** badge opens the preset. |
| 4–10 s | A reader changes `> 2` to `> 3`. TryGit marks the previous result **Outdated**. Pressing **Run** produces `[4,5]`. The edit stays in that tab. |
| 10–15 s | Separately, a maintainer changes the filter in a README and leaves the old result. Running `npx trygit verify` reports that line 1 disagrees with the documented output. |
| 15–19 s | The maintainer changes the expected line to `[4,5]` and runs the check again. The example passes. |
| 19–22 s | [TryGit on GitHub](https://github.com/aamirHafeez/TryGit) shows how to add your own command. |
