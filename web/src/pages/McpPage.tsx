import styles from './McpPage.module.scss';

const MCP_URL = 'https://bosun-catalog-mcp.sc-bosun.workers.dev/mcp';

/**
 * Public page (outside the auth gate) — the Catalog MCP server: what
 * it is, the endpoint URL, and how to connect from the usual clients.
 */
export function McpPage() {
  return (
    <article className={styles.page}>
      <h1>Catalog MCP</h1>

      <p>
        Bosun&rsquo;s game-data Catalog — materials, crafting blueprints
        and costs, mining locations, player-market price estimates — is
        available to any AI chat that speaks{' '}
        <a href="https://modelcontextprotocol.io" target="_blank" rel="noreferrer">
          MCP
        </a>
        . Read-only public game data: no account, no sign-up, nothing of
        yours is shared with it.
      </p>

      <pre className={styles.endpoint}>
        <code>{MCP_URL}</code>
      </pre>

      <h2>Connect from Claude</h2>
      <p>
        On{' '}
        <a href="https://claude.ai" target="_blank" rel="noreferrer">
          claude.ai
        </a>{' '}
        (any plan, including Free): <strong>Settings → Plugins → Connectors →
        Find and add more plugins → Add custom connector</strong>, paste the
        URL above, done. Three
        ready-made prompts (<em>craft-plan</em>, <em>mining-run</em>,{' '}
        <em>price-check</em>) appear in the <strong>+</strong> menu once
        connected.
      </p>
      <p>In Claude Code:</p>
      <pre className={styles.endpoint}>
        <code>claude mcp add --transport http bosun-catalog {MCP_URL}</code>
      </pre>
      <p>
        Cursor, VS Code with Copilot, ChatGPT&rsquo;s developer mode and
        anything else that takes a remote MCP URL work the same way —
        paste the endpoint, no auth.
      </p>

      <h2>Signed in: your own ledger</h2>
      <p>
        With a Bosun account the same server can also read <em>your</em>{' '}
        Materials, wishlist, owned blueprints, fleet and history —
        read-only, on your request, revocable. Make a connection under{' '}
        <a href="/settings/connections">Settings → Connections</a>; the
        page shows the exact lines to paste.
      </p>

      <h2>What to ask</h2>
      <ul>
        <li>&ldquo;What do I need to craft a 33%-or-better Helix II for the MOLE?&rdquo;</li>
        <li>&ldquo;Where do I mine high-quality Quantanium, and what does it sell for?&rdquo;</li>
        <li>&ldquo;Which materials can&rsquo;t be obtained by dismantling items?&rdquo;</li>
        <li>&ldquo;What does a P8-AR dismantle into — and what quality comes back?&rdquo;</li>
        <li>&ldquo;Which coolers fit my Zeus, and what would a crafted one give me?&rdquo;</li>
      </ul>

      <h2>What&rsquo;s inside</h2>
      <p>
        Fifteen tools over the same per-build data snapshots this site
        uses, plus the know-how to use them well: the quality system
        (exact 0&ndash;1000 values, the q0/q500 traps), crafting slot
        mechanics and a calibrated craft-outcome model, market
        reliability rules, ship ports and the components that fit them,
        what signatures, shields, armor and quantum drive numbers mean,
        and curated field notes where the wiki data has gaps. Every answer states the game build it describes.
      </p>

      <p className={styles.disclaimer}>
        Game data from the Star Citizen Wiki and scmdb; prices from
        Bosun&rsquo;s own market history. Models marked
        &ldquo;calibrated&rdquo; are community-verified approximations —
        trust, but verify in game. See <a href="/thanks">Thanks</a> for
        full credits.
      </p>
    </article>
  );
}
