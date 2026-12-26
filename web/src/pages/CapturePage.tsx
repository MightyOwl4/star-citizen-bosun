import { ReticleIcon } from '@/components/Icons/Icons';
import { docsUrl } from '@/lib/docs';
import { MAINTENANCE } from '@/lib/maintenance';
import styles from './CapturePage.module.scss';

/**
 * Public page for the desktop companion (feature 005's capture
 * pipeline) — pitch and download on top, the long read below, the
 * download again with its fine print at the end.
 */
const SOURCE = 'https://github.com/MightyOwl4/star-citizen-bosun';
// the repository's latest release is always the desktop app's: web
// releases are created with --latest=false (RELEASING.md)
const RELEASES = `${SOURCE}/releases/latest`;
const AI_CHECK = docsUrl('privacy/check-bosun-with-an-ai/');

/** The download button — or, while its place is closed, a line
 *  saying it is paused. */
function Download() {
  if (MAINTENANCE?.downloadsPaused) {
    return (
      <span className={styles.downloadPaused}>
        Download paused for the moment
      </span>
    );
  }
  return (
    <a className={styles.download} href={RELEASES} target="_blank" rel="noreferrer">
      Download for Windows
    </a>
  );
}
export function CapturePage() {
  return (
    <article className={styles.page}>
      <div className={styles.hero}>
        <ReticleIcon size={64} className={styles.heroIcon} />
        <h1>Bosun Capture</h1>
      </div>

      <p className={styles.pitch}>
        You&rsquo;re standing at the refinery terminal. Eleven yield rows,
        five materials, quality values you&rsquo;ll never remember by the
        time you dock. The old way: squint, alt-tab, type, typo, sigh.
        The Bosun way: <strong>press one hotkey.</strong>
      </p>

      <p className={styles.cta}>
        <Download />
        <span className={styles.ctaNote}>
          Free and open source, not signed yet &mdash;{' '}
          <a href="#get-it">what to expect when you run it</a>.
        </span>
      </p>

      <h2>What it does</h2>
      <ul>
        <li>
          <strong>Hotkey → ledger.</strong> Capture your refinery work
          orders off the screen; on-device OCR reads every material,
          quality, and yield — validated against the game&rsquo;s actual
          tier constants, so a misread 33O can&rsquo;t sneak past as
          quality 330&hellip; wait, bad example. It knows. It always
          knows.
        </li>
        <li>
          <strong>Confirm, don&rsquo;t retype.</strong> A review dialog
          shows exactly what was read, flags anything uncertain, and
          pushes to your account in one click. Recaptures merge —
          scroll the terminal, snap again, nothing doubles.
        </li>
        <li>
          <strong>Lives in your tray.</strong> Sign in once with the
          same Discord/Google account; ETAs land on the web app with a
          live countdown, ready for transfer or a transit the moment
          the refinery finishes.
        </li>
      </ul>

      <h2>How it works</h2>
      <p>
        One hotkey, everything local. Bosun grabs a screenshot,
        recognizes which game screen it&rsquo;s looking at by matching
        visual anchors, and reads it with on-device OCR —{' '}
        <a
          href="https://github.com/RapidAI/RapidOCR"
          target="_blank"
          rel="noreferrer"
        >
          RapidOCR
        </a>
        , an open-source engine running PaddleOCR&rsquo;s recognition
        models on your CPU. Nothing leaves your machine until you
        approve the result.
      </p>
      <p>
        Raw OCR alone would misread the &rsquo;verse&rsquo;s fonts
        daily, so every value has to survive a reality check: names are
        fuzzy-matched against the game&rsquo;s actual vocabulary (ores,
        refineries, methods) and numbers are validated against the real
        tier constants before the confirm dialog will vouch for them.
      </p>
      <p>
        Optional extra: if{' '}
        <a
          href="https://github.com/UB-Mannheim/tesseract/wiki"
          target="_blank"
          rel="noreferrer"
        >
          Tesseract OCR
        </a>{' '}
        is installed on your machine, Bosun quietly consults it as a
        second opinion on stubborn digits. Depending on your resolution
        and lighting it may or may not improve accuracy — the app is
        complete without it and will never nag you to install it. If you
        want the second opinion:
      </p>
      <ol className={styles.steps}>
        <li>
          Install it. In PowerShell:
          <pre className={styles.cmd}>
            <code>winget install UB-Mannheim.TesseractOCR</code>
          </pre>
          Or run the Windows installer from{' '}
          <a
            href="https://github.com/UB-Mannheim/tesseract/wiki"
            target="_blank"
            rel="noreferrer"
          >
            UB Mannheim
          </a>{' '}
          (<code>tesseract-ocr-w64-setup-*.exe</code>) by hand. The
          default components are all Bosun uses &mdash; it only ever
          reads digits, so no extra language packs. Keep the default
          folder, <code>C:\Program Files\Tesseract-OCR</code>.
        </li>
        <li>
          Neither route puts it on the PATH. Bosun looks in that default
          folder on its own, so if you kept it you are done with this
          step. Installed somewhere else? Put the folder on your PATH. In
          PowerShell, once:
          <pre className={styles.cmd}>
            <code>
              {"[Environment]::SetEnvironmentVariable('Path', [Environment]::GetEnvironmentVariable('Path','User') + ';C:\\Program Files\\Tesseract-OCR', 'User')"}
            </code>
          </pre>
          Or by hand: Settings &rarr; System &rarr; About &rarr; Advanced
          system settings &rarr; Environment Variables &rarr; your{' '}
          <em>Path</em> &rarr; New &rarr; that folder.
        </li>
        <li>
          Restart Bosun and read its window: the extractor line says{' '}
          <code>tesseract found</code> or <code>tesseract not found</code>{' '}
          (the tray menu and <code>bosun.log</code> carry the same line). From
          then on a digit the OCR is unsure about gets a second read;
          hover a cell in the confirm dialog and it says who read it
          (<em>tesseract</em>). Nothing else changes: no setting, no
          window, and if the binary is ever missing again the app simply
          goes back to reading alone.
        </li>
      </ol>

      <h2 className={styles.helperHeading}>
        AI Vision helper
        <span className={styles.experimental}>experimental</span>
      </h2>
      <p>
        A second pair of eyes, optional. Run a small vision-language
        model on your own GPU and Bosun reads every capture twice: the
        OCR and the model, each blind to the other, merged cell by cell.
        Where both agree the amber clears; where they disagree you see
        both readings and swap with a right-click. A row only the OCR
        produced that matches no material is dropped as panel furniture.
        Every cell says who read it &mdash; hover it. Nothing is bundled
        and nothing leaves your machine; without a model the app behaves
        exactly as before, and says so in its window.
      </p>
      <p>
        The honest part: on the GPU the 8B model holds about{' '}
        <strong>6.6 GB of VRAM for the whole session</strong>, next to
        the game, and memory is decided when the game launches &mdash; if
        the game ate it, nothing can be loaded later. By card:
      </p>
      <table className={styles.vram}>
        <thead>
          <tr>
            <th>VRAM *</th>
            <th>Run</th>
            <th>Expect</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>32 GB</td>
            <td>
              <code>qwen3-vl:8b-instruct</code> on the GPU
            </td>
            <td>6.6 GB resident, a capture in 5&ndash;8 s (measured, RTX 5090)</td>
          </tr>
          <tr>
            <td>24 GB</td>
            <td>
              <code>qwen3-vl:4b-instruct</code> on the GPU; the 8B only if the
              game leaves 7 GB free at your settings
            </td>
            <td>~4 GB resident (estimate, not yet measured)</td>
          </tr>
          <tr>
            <td>16 GB and below</td>
            <td>
              off the GPU, from system RAM &mdash; see{' '}
              <a href="#helper-cpu">the RAM path</a> below
            </td>
            <td>a minute or more per capture (estimate)</td>
          </tr>
        </tbody>
      </table>
      <p className={styles.footnote}>
        * Find your row by the card&rsquo;s memory, whatever its name: a
        4090 and a 7900 XTX are both 24 GB cards. Where it says
        estimate, nobody has measured it yet &mdash; your numbers are
        welcome.
      </p>
      <p className={styles.footnote}>
        A model on the GPU is not free of system memory. Windows
        reserves system memory to match the video memory a program
        takes: with the 8B on the card, ollama&rsquo;s model server had
        9.7 GB reserved and 1.2 GB actually in RAM (measured, RTX
        5090). The reserve takes no RAM, but it counts against what
        Windows can hand out &mdash; RAM plus page file &mdash; and so
        does the game&rsquo;s own. With a small, fixed page file that
        limit is reached long before RAM is full; let Windows manage
        the page file, or give it room.
      </p>
      <ol className={styles.steps}>
        <li>
          Install{' '}
          <a href="https://ollama.com/download" target="_blank" rel="noreferrer">
            ollama
          </a>{' '}
          (free, open source; it serves the model on your machine).
        </li>
        <li>
          Pull the model in a terminal &mdash; about 6 GB:
          <pre className={styles.cmd}>
            <code>ollama pull qwen3-vl:8b-instruct</code>
          </pre>
          Take the <code>-instruct</code> tag. The bare <code>qwen3-vl:8b</code>{' '}
          is the &ldquo;thinking&rdquo; model: slower and worse at this.{' '}
          <code>qwen3-vl:4b-instruct</code> (~3 GB) is the lighter option
          for the CPU path.
        </li>
        <li>
          Keep the model resident and its memory small. In PowerShell,
          once:
          <pre className={styles.cmd}>
            <code>
              {"[Environment]::SetEnvironmentVariable('OLLAMA_KEEP_ALIVE','-1','User')\n"}
              {"[Environment]::SetEnvironmentVariable('OLLAMA_CONTEXT_LENGTH','8192','User')\n"}
              {"[Environment]::SetEnvironmentVariable('LLAMA_ARG_CACHE_RAM','0','User')"}
            </code>
          </pre>
          Then quit ollama from the tray icon and start it again from the
          Start menu. (Without the second line ollama reserves 10 GB for
          a context this job never needs; without the third it keeps
          every scan it has read in RAM, up to 8 GB, and none of them
          is ever asked for again.)
        </li>
        <li>
          Optional, NVIDIA: Control Panel &rarr; Manage 3D settings &rarr;
          ollama &rarr; <em>CUDA - Sysmem Fallback Policy</em> ={' '}
          <em>Prefer No Sysmem Fallback</em>. A tight fit then fails
          honestly (helper off) instead of paging VRAM to RAM and
          stuttering the game.
        </li>
        <li>
          Start Bosun. The main window reads{' '}
          <code>vision helper: qwen3-vl:8b-instruct &hellip; ready &middot; 6.6 GB resident</code>{' '}
          &mdash; or why it is off, with a Retry. The capture hum tells you
          too: a slow sonar sweep means the model is reading; the plain hum
          means OCR alone, so a forgotten model is audible before the
          dialog is up.
        </li>
      </ol>

      <h3 id="helper-cpu" className={styles.subHeading}>
        If you lack VRAM but have enough RAM (48 GB or more)
      </h3>
      <p>
        The model runs from system RAM on the CPU instead. Slow &mdash; a
        minute or more per capture, nobody has measured it yet &mdash; but
        it works, and the game keeps its VRAM. The 8B needs about 7 GB of
        RAM free next to the game, the 4B about 4 GB. Install ollama as
        above, then in PowerShell, once:
      </p>
      <pre className={styles.cmd}>
        <code>
          {"ollama pull qwen3-vl:8b-instruct\n"}
          {"[Environment]::SetEnvironmentVariable('OLLAMA_KEEP_ALIVE','-1','User')\n"}
          {"[Environment]::SetEnvironmentVariable('OLLAMA_CONTEXT_LENGTH','8192','User')\n"}
          {"[Environment]::SetEnvironmentVariable('LLAMA_ARG_CACHE_RAM','0','User')\n"}
          {"[Environment]::SetEnvironmentVariable('CUDA_VISIBLE_DEVICES','-1','User')"}
        </code>
      </pre>
      <p>
        The first line fetches the model (about 6 GB; <code>qwen3-vl:4b-instruct</code>{' '}
        is the lighter choice). The next two keep it loaded and its
        context small, so it stays pinned in RAM between captures instead
        of reloading each time. The fourth stops it keeping every scan
        it has read (up to 8 GB of RAM for nothing). The last hides the GPU from ollama so it
        never tries VRAM &mdash; note it hides the GPU from every CUDA
        program started under your account, so clear it if you run other
        CUDA tools. Then quit ollama from the tray icon and start it again
        from the Start menu.
      </p>
      <p>
        Finally give Bosun time to wait for the slow read. In{' '}
        <code>%USERPROFILE%\.bosun\config.json</code> add:
      </p>
      <pre className={styles.cmd}>
        <code>{'{\n  "helper": { "timeout_s": 180 }\n}'}</code>
      </pre>
      <p>
        Without it the helper gives up at the default timeout and the
        capture falls back to OCR alone. Bosun&rsquo;s window then reads{' '}
        <code>ready</code> with the model&rsquo;s size resident, the same
        as on a GPU.
      </p>
      <p>
        Every capture is also kept losslessly in{' '}
        <code>~/.bosun/captures/</code> (the last 200) with what each
        reader saw and what you confirmed &mdash; your evidence when a
        read goes wrong, and the corpus that grades the readers. Delete
        it whenever you like. Experimental means exactly that: it has
        read real work orders at Ruin for one evening. Bring what it
        gets wrong to the Discord.
      </p>

      <h2 className={styles.helperHeading}>
        Box scan
        <span className={styles.experimental}>experimental</span>
      </h2>
      <p>
        The freight kiosk shows your ore as boxes; Bosun reads them into
        the ledger&rsquo;s box rows. Open the kiosk, press Ctrl+Alt+Z,
        then <strong>hover each box tile and tap Left Shift</strong> (or
        hover each box tile and hold still, in dwell mode): the companion
        takes one screenshot (a shutter click), reads the tooltip
        (material, quality, box size, fill) and lists it in a small
        collecting window with a ping; a shot that reads nothing is
        retried by itself while the cursor stays. A tall warehouse is
        scanned in pages: scroll, tap Right Shift, hover on. It is still
        a passive capture anchored by where Windows says the cursor is
        and whether a key is down; nothing is sent to the game. The
        grid&rsquo;s tile labels count whether you hovered them all.
        Press the chord again when done.
      </p>
      <p>
        The kiosk does not name its location, so the confirm dialog
        asks: your last confirmed location is pre-filled amber for you
        to check, and Confirm waits until one is picked. The dialog
        shows every scanned material and quality with what the ledger
        holds there, what was scanned and the difference, expandable to
        the boxes themselves. <strong>Confirm replaces exactly those
        pairs at that location</strong> &mdash; everything else there
        stays &mdash; and History shows the rows as <em>scanned</em>.
        Cancel writes nothing. Empty containers (the refinery&rsquo;s
        empty-box bug) are skipped and counted. Experimental: it has
        read one kiosk at Lorville so far; bring other kiosks&rsquo;
        screenshots to the Discord.
      </p>

      <h2>Logbook</h2>
      <p>
        The game writes a log file as it runs, and can publish a local
        telemetry stream. If you agree — Bosun asks once at start, before
        reading either, and no answer is No — the companion follows both
        and keeps a logbook in your account: where you are, your aUEC
        balance, ships boarded and called, items and cargo moved, shop
        purchases and sales, commodity trades, ore sold at a refinery, aUEC
        you sent or received, when the game was started and closed, and when you entered and left the
        universe. The website shows your current location
        and balance in the header; the rest is stored for you.
      </p>
      <p>
        The log is full of other players, and none of that is read: a
        line is looked at only as far as its type, and a type that is not
        on the list ends it there. Two things about other people are
        kept, because the event is yours: the handle on the other side
        of an aUEC transfer, and the owner of a ship you board. The log
        and the stream themselves never leave your machine. Two switches
        in the companion&rsquo;s Settings choose what is kept, past
        sessions can be imported from the logs the game keeps, and the
        logbook can be turned off there at any time. Since Star Citizen
        5.0 the game hands its telemetry only to an app that knows its
        passphrase: you copy it in the game&rsquo;s options and paste it
        into the companion&rsquo;s Settings. It stays on your machine,
        and Bosun never takes it from the game&rsquo;s files.
      </p>

      <h2>What it will never do</h2>
      <p>
        No memory reading, no injection, no hooks, no input automation —
        nothing that touches the game process, and no game file is ever
        changed. Capture is a passive screenshot of what&rsquo;s already
        on your screen, processed locally on your CPU; the logbook reads
        only what the game itself writes out. Built to be boringly,
        demonstrably EULA-friendly.
      </p>

      <h2>Don&rsquo;t take our word for it</h2>
      <p>
        A program from a stranger on the internet deserves a second
        look, and the paragraph above is only a claim. The{' '}
        <a href={SOURCE} target="_blank" rel="noreferrer">
          source code is open
        </a>
        , so it can be checked. Not a developer? An AI assistant of
        your choice can read the code for you:{' '}
        <a href={AI_CHECK} target="_blank" rel="noreferrer">
          a ready-made prompt and five steps
        </a>{' '}
        have it audit the exact version you run and answer two
        questions &mdash; does the app touch anything that has nothing
        to do with Star Citizen or Bosun, and does it send anything you
        did not agree to. It is a second opinion, not a proof.
      </p>

      <h2 id="get-it">Get it</h2>
      <p>
        <Download />
      </p>
      <p>
        Take <code>bosun-setup</code>: it installs Bosun for your
        Windows account only, asks for no administrator rights, and
        adds a Start menu entry and an uninstaller. It touches neither
        the game nor your data. The plain <code>bosun</code> exe beside
        it is the same program without the installer.
      </p>
      <p>
        The files are not signed yet, so Windows SmartScreen will raise
        an eyebrow the first time (&ldquo;More info&rdquo; →
        &ldquo;Run anyway&rdquo;). If nothing appears after that, the
        app&rsquo;s log at <code>%USERPROFILE%\.bosun\bosun.log</code>{' '}
        says why &mdash; bring it along. Every release publishes its SHA-256
        so you can verify exactly what you got. The &rsquo;verse&rsquo;s
        creative lighting still fools a read now and then, which is what
        the review step is for — bring what it gets wrong to the{' '}
        <a
          href="https://discord.gg/T8fceZxsze"
          target="_blank"
          rel="noreferrer"
        >
          support Discord
        </a>
        .
      </p>
    </article>
  );
}
