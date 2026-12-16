# Semantic Hot & Cold

**[▶ Play now in your browser](https://maryamnisar.github.io/Deduction-Game/)**

Find the secret word by guessing words related to it in meaning. You have unlimited guesses and **rank #1 wins**.

## How to play

1. **Choose a mode.** Pick **Daily Challenge** (shown as **Daily** on phones) for today’s word, or **Unlimited** to play as many rounds as you like.
2. **Make your first guess.** Type one English word, such as `flower`, and press **Enter** or tap **Guess**.
3. **Follow the rank.** A smaller number means a closer match. If `rain` ranks #127 and `beach` ranks #46, try words related to the beach, such as `sand` or `wave`.
4. **Keep going until you reach #1.** Tap **Hint** if you get stuck. Once you win, use **Share score** to share your result without revealing the answer.

![An example game showing hot, warm and cold guesses in rank order](assets/gameplay.png)

| Rank | Temperature | Bar |
| --- | --- | --- |
| 1–100 | Hot | Red |
| 101–1,000 | Warm | Yellow |
| 1,001–15,000 | Cold | Blue |

Longer bars mean closer ranks. The game also shows the exact rank and a text label. History starts in **Best first** order. Switch to **Latest first** to retrace your guesses.

- **Hint** reveals a word halfway from your best rank to #1. For example, #801 gives #401, then #201. Hints update your best rank and are counted separately. You need one guess to start. At #2, only the answer remains, so hints stop.
- **Share score** copies the daily puzzle number or Unlimited label, result, guess and hint counts, temperature totals for your own guesses, and a link. It never includes guessed words or the answer. A text box is available if clipboard access is blocked.
- The theme follows the system until you switch it. Progress, solved days, and streaks use browser-local storage. Private windows, clearing site data, or changing devices can reset progress. No guesses are sent to a server.

### Switching modes and starting a new game

- **Daily Challenge** gives everyone the same word until midnight UTC. Solve consecutive days to build your streak.
- **Unlimited** starts a random puzzle on first use and resumes your current round on later visits. Tap **New Game** for a different word. If you have unsolved guesses, confirm the change or choose **Keep playing**. After a win, the next round starts with one tap.

Switching modes preserves both histories. The game remembers your last mode on refresh. The statistics panel counts Unlimited rounds separately from daily wins and streaks. A round counts as played when you submit your first valid guess. The share summary identifies Unlimited scores.

### Which words count?

The game includes **365 puzzles**, each with **15,000 English words**. Capitalization and surrounding spaces do not matter. Words outside the list, punctuation, phrases, and duplicate guesses do not use a turn.

## Play locally

The game runs entirely in the browser, with no inference service, API keys, database, build step, or scheduled job.

Unzip the project and open a terminal in the directory containing `index.html`.

```sh
python3 -m http.server 3000
```

Visit [localhost:3000](http://localhost:3000/). On Windows you can use `py -m http.server 3000`. Serve the files over HTTP because browsers restrict data requests from `file://` pages. No Python packages are needed to play.

## Deploy to GitHub Pages

1. Create a GitHub repository. Put the **contents** of the project directory at the root of the `main` branch. Confirm that `index.html` is at the root.
2. In the repository, open **Settings → Pages**. Under **Build and deployment**, choose **Deploy from a branch**.
3. Select **main** and **/(root)**, then **Save**. When deployment finishes, open the URL shown on the Pages screen, usually `https://USERNAME.github.io/REPOSITORY/`.
4. Submit a guess, refresh, and confirm the guess is still there. If a puzzle fails to load, check that the entire generated `daily-…` folder was committed alongside the matching JSON.

For a new, empty repository, you can push from the unzipped directory with Git. Replace the two placeholders first. Git avoids the web uploader’s file-count limit.

```sh
git init -b main
git add .
git commit -m "Publish Semantic Hot & Cold"
git remote add origin https://github.com/USERNAME/REPOSITORY.git
git push -u origin main
```

The static site requires only `index.html`, `style.css`, `game.js`, `assets/`, `puzzle_data.json`, the generated daily folder, and the data attribution below. Keep `.nojekyll` to bypass Jekyll. All asset paths are relative, so repository subpaths work. Keep the embedding archive and virtual environment out of source control.

## Generate puzzles

Python is used only to prepare new rankings. The generator was tested with **Python 3.12**. Create a virtual environment in the repository root.

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
```

On Windows PowerShell, activate with `.venv\Scripts\Activate.ps1`. The first generator run downloads about 134 MB of pretrained GloVe vectors through Gensim. Subsequent runs reuse its cache.

### Try a single word

```sh
python generate_puzzle.py ocean --output sample/puzzle_data.json
python verify_puzzles.py sample/puzzle_data.json
```

To replace the active game with a **fixed** target, run `python generate_puzzle.py ocean`. This overwrites the root JSON. In this mode the same word is used every day until you publish another puzzle. To restore the rotation, use the next command.

### Build or change the daily rotation

```sh
python generate_puzzle.py --targets targets.txt
python verify_puzzles.py --targets targets.txt
```

Edit `targets.txt` to choose a different sequence of distinct answers, one per line. Every target must appear in `vocabulary.txt`. To introduce a new word, replace an unused vocabulary entry and confirm the new word has a GloVe vector. Keep exactly 15,000 unique lowercase ASCII words. A custom list can be supplied with `--vocabulary path/to/words.txt`.

For offline generation, download the [Gensim GloVe 100d archive](https://github.com/RaRe-Technologies/gensim-data/releases/download/glove-wiki-gigaword-100/glove-wiki-gigaword-100.gz) once. Pass `--vectors path/to/glove-wiki-gigaword-100.gz` to either generation command. This archive uses word2vec text format with a header.

The generator writes the JSON and, for multiple words, a content-versioned `daily-…` directory. Commit them together. Once the new files are live, older daily directories can be removed. The script never deletes previous sets automatically.

### Scheduling and storage

Puzzle #1 is January 1, 2026 UTC. If `d` is the signed number of UTC days since that date, the slot is `((d % days) + days) % days`. The first target occupies slot zero. The included set repeats after 365 days. For a different start date, update `epoch` in `game.js` before launch. An open Daily Challenge checks for rollover every second and again when it becomes visible. Midnight never interrupts an Unlimited round.

Unlimited draws from the same precomputed rankings without replacement until the eligible pool runs out. Each new draw skips the previous word and today’s daily word. With exactly two custom targets, rounds alternate between them. For a single fixed target the mode selector is hidden. Only the current Unlimited round, remaining pool and aggregate counts are saved, so storage use stays bounded across rounds.

The first ranking is stored as a sorted `words` array in `puzzle_data.json` (about 149 KiB). The optional `rotation` object specifies the total day count and folder. Each additional ranking is a permutation of zero-based indices into that array, encoded as 15,000 little-endian unsigned 16-bit integers. The browser requests at most one 30,000-byte ranking file per puzzle. A map makes subsequent guesses local lookups.

**Spoilers are possible.** Static clients necessarily receive enough information to reconstruct the answer. The game is suitable for casual play. It cannot enforce competitive score integrity or hide future answers from someone inspecting the assets.

## How the rankings work

The generator loads Gensim’s `glove-wiki-gigaword-100` model. Each word has a 100-dimensional vector learned from word co-occurrence in Wikipedia and Gigaword. For target vector **t** and candidate **v**, the score is

```text
cosine(t, v) = dot(t, v) / (norm(t) × norm(v))
```

It normalizes each vector once, computes dot products in batches, and sorts scores from highest to lowest. The target is forced to #1. Exact ties among other words preserve alphabetical order. Only ranks reach the browser. A nonlinear bar scale makes changes near the top easier to see.

For example, generating **ocean** places **sea** at #2 in the supplied vocabulary. Related words can be opposites or occur in the same situation. A single vector combines a word’s different senses and can reflect biases in the training text.

## Files and verification

| Path | Purpose |
| --- | --- |
| `index.html`, `style.css`, `game.js` | Interface, controls, daily selection, local state, and sharing |
| `assets/` | Local illustrations, fonts, and source notices |
| `puzzle_data.json`, `daily-*/` | Ready-to-serve rankings |
| `generate_puzzle.py`, `requirements.txt` | Offline ranking pipeline and dependencies |
| `vocabulary.txt`, `targets.txt` | Candidate list and ordered answer list |
| `verify_puzzles.py` | Standard-library integrity and answer-order checks |

Run `python verify_puzzles.py --targets targets.txt` after regenerating the rotation. It checks every file for a complete permutation, distinct targets, and agreement with the target list. Run `node --check game.js` for an optional syntax check.

## Data and attribution

- [GloVe](https://nlp.stanford.edu/projects/glove/), Jeffrey Pennington, Richard Socher, and Christopher D. Manning (2014), *GloVe: Global Vectors for Word Representation*. Vectors obtained through [Gensim Data](https://github.com/piskvorky/gensim-data). The pretrained model is not shipped with the game.
- The vocabulary combines manually selected common words with English frequency data from [wordfreq](https://github.com/rspeer/wordfreq) by Robyn Speer, filtered against [Wordnik](https://github.com/wordnik/wordlist) and the embedding vocabulary. It was deduplicated and edited to improve everyday word coverage. The adapted word list and distributed puzzle data are available under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Retain the [wordfreq credits](assets/wordfreq-NOTICE.md) and [Wordnik license](assets/wordnik-LICENSE.txt).
- [DM Sans](assets/dmsans-LICENSE.txt) and [Lilita One](assets/lilitaone-LICENSE.txt) are bundled under the SIL Open Font License.
