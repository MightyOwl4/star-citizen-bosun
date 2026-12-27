import styles from './ThanksPage.module.scss';

/**
 * Public page (outside the auth gate) — credits for every community
 * source and tool Bosun builds on. All attribution lives here; the
 * footer and in-app popups just link to it.
 */
export function ThanksPage() {
  return (
    <article className={styles.page}>
      <h1>Thanks</h1>

      <p>
        Bosun stands on the work of the Star Citizen community. Nothing
        here would exist without these projects — go visit them.
      </p>

      <h2>Data sources</h2>
      <ul>
        <li>
          <strong>
            <a href="https://scmdb.net" target="_blank" rel="noreferrer">
              SCMDB
            </a>
          </strong>{' '}
          — the primary source of everything under Crafting: every
          blueprint with its recipe, quality curves and product stats,
          and which missions, events and trades give a blueprint, read
          from their public data files within hours of a patch. If you
          want to know which mission exactly, that is their site.
        </li>
        <li>
          <strong>
            <a href="https://starcitizen.tools" target="_blank" rel="noreferrer">
              Star Citizen Wiki
            </a>
          </strong>{' '}
          — the backbone of the rest: items, ships, places, mining data
          and the images throughout the app come from the wiki&rsquo;s
          public API, licensed{' '}
          <a
            href="https://creativecommons.org/licenses/by-sa/4.0/"
            target="_blank"
            rel="noreferrer"
          >
            CC-BY-SA
          </a>
          .
        </li>
        <li>
          <strong>
            <a href="https://scmdb.net" target="_blank" rel="noreferrer">
              scmdb
            </a>{' '}
            &amp; sc-mining-hud (RainbowRamen)
          </strong>{' '}
          — the community scan-code table behind our per-ore scan
          signatures and the rarity-based quantity caps on element
          cards. A design inspiration too.
        </li>
        <li>
          <strong>
            <a href="https://strata.celd.space" target="_blank" rel="noreferrer">
              Strata
            </a>
          </strong>{' '}
          — the element-code curation our ore badges mirror: periodic
          symbols where the ore is a real element, their invented
          two-letter codes otherwise.
        </li>
        <li>
          <strong>
            <a href="https://uexcorp.space" target="_blank" rel="noreferrer">
              UEX
            </a>
          </strong>{' '}
          — terminology we happily adopt (&ldquo;harvestables&rdquo;), the
          market prices and history behind the Trade view, and the
          marketplace stock endpoint they built within two days of being
          asked, which lets your listings follow your stock. Their
          wordmark marks the UEX lens, with their blessing.
        </li>
      </ul>

      <h2>Under the hood</h2>
      <ul>
        <li>
          <strong>
            <a
              href="https://github.com/RapidAI/RapidOCR"
              target="_blank"
              rel="noreferrer"
            >
              RapidOCR
            </a>
          </strong>{' '}
          — the open-source OCR engine (PaddleOCR&rsquo;s models on ONNX
          Runtime) that reads game screens in Bosun Capture, entirely
          on-device.
        </li>
        <li>
          <strong>
            <a
              href="https://github.com/tesseract-ocr/tesseract"
              target="_blank"
              rel="noreferrer"
            >
              Tesseract
            </a>
          </strong>{' '}
          — the veteran open-source OCR engine Capture consults as an
          optional second opinion on digits, when it&rsquo;s installed.
        </li>
        <li>
          <strong>
            <a
              href="https://freesound.org/s/881010/"
              target="_blank"
              rel="noreferrer"
            >
              Retro_UI_Click_42
            </a>
          </strong>{' '}
          — by SignatureSoundsOrg on Freesound, given to the public
          domain: the sound the desktop app plays when a UEX watch finds
          a listing.
        </li>
      </ul>

      <p className={styles.disclaimer}>
        Bosun is an unofficial fan project, not affiliated with Cloud
        Imperium Games. Star Citizen®, Squadron 42® and Cloud Imperium®
        are registered trademarks of Cloud Imperium Rights LLC.
      </p>
    </article>
  );
}
