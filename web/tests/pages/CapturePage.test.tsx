import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { Maintenance } from '@/lib/maintenance';
import { CapturePage } from '@/pages/CapturePage';

// the page as it normally is; one test below switches the move's notice on
const move = vi.hoisted(() => ({ now: null as Maintenance | null }));
vi.mock('@/lib/maintenance', () => ({
  get MAINTENANCE() {
    return move.now;
  },
}));

describe('CapturePage', () => {
  beforeEach(() => {
    move.now = null;
  });

  it('while the download has no public home, says it is paused and links to no closed place', () => {
    move.now = { note: null, downloadsPaused: true };
    render(<CapturePage />);
    expect(screen.queryByRole('link', { name: /download for windows/i })).toBeNull();
    expect(screen.getAllByText(/download paused — it returns with bosun 1\.0/i)).toHaveLength(2);
    expect(screen.queryByRole('link', { name: /issue tracker/i })).toBeNull();
    expect(document.querySelector('a[href*="bosun-releases"]')).toBeNull();
    // the way to reach us stays
    expect(screen.getByRole('link', { name: /support discord/i })).toBeInTheDocument();
  });

  it('says the code is open and how someone who is no developer can have it checked', () => {
    render(<CapturePage />);
    expect(screen.getByRole('heading', { name: /take our word for it/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /source code is open/i })).toHaveAttribute(
      'href',
      'https://github.com/MightyOwl4/star-citizen-bosun',
    );
    expect(screen.getByRole('link', { name: /ready-made prompt/i })).toHaveAttribute(
      'href',
      'https://github.com/MightyOwl4/star-citizen-bosun/blob/main/docs/check-bosun-with-an-ai.md',
    );
    expect(screen.getByText(/a second opinion, not a proof/i)).toBeInTheDocument();
  });

  it('documents the vision helper as experimental with its setup steps', () => {
    render(<CapturePage />);
    expect(screen.getByRole('heading', { name: /vision helper/i })).toBeInTheDocument();
    // two experimental sections now: the helper and the box scan (042)
    expect(screen.getAllByText('experimental')).toHaveLength(2);
    expect(screen.getByRole('heading', { name: /box scan/i })).toBeInTheDocument();
    expect(screen.getByText(/hover each box tile and hold still/)).toBeInTheDocument();
    // the one model tag that works, and the two settings that keep it lean
    expect(screen.getByText('ollama pull qwen3-vl:8b-instruct')).toBeInTheDocument();
    // once in the GPU steps, once in the RAM path's paste-able block
    expect(screen.getAllByText(/OLLAMA_KEEP_ALIVE/)).toHaveLength(2);
    expect(screen.getAllByText(/OLLAMA_CONTEXT_LENGTH/)).toHaveLength(2);
    // a model on the GPU still reserves system memory: said, with the measure
    expect(screen.getByText(/9\.7 GB reserved/)).toBeInTheDocument();
    // and the one that stops the model server keeping every scan in RAM
    expect(screen.getAllByText(/LLAMA_ARG_CACHE_RAM/)).toHaveLength(2);
    // the VRAM honesty line
    expect(screen.getByText(/6\.6 GB of VRAM/)).toBeInTheDocument();
    // the RAM path: its own section, one paste-able block, the timeout
    expect(screen.getByRole('heading', { name: /lack VRAM but have enough RAM/ })).toHaveAttribute(
      'id',
      'helper-cpu',
    );
    expect(screen.getByText(/CUDA_VISIBLE_DEVICES','-1'/)).toBeInTheDocument();
    expect(screen.getByText(/"timeout_s": 180/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /the RAM path/ })).toHaveAttribute('href', '#helper-cpu');
  });

  it('tells how to install the optional Tesseract second opinion', () => {
    render(<CapturePage />);
    expect(screen.getByRole('link', { name: 'UB Mannheim' })).toHaveAttribute(
      'href',
      'https://github.com/UB-Mannheim/tesseract/wiki',
    );
    // the one step people miss: the installer leaves PATH alone
    // the backslashes must survive the JSX string literal
    expect(screen.getByText(/;C:\\Program Files\\Tesseract-OCR', 'User'\)/)).toBeInTheDocument();
    expect(screen.getByText('tesseract found')).toBeInTheDocument();
    expect(screen.getByText('winget install UB-Mannheim.TesseractOCR')).toBeInTheDocument();
  });

  it('puts the download under the pitch, before the long read, and again at the end', () => {
    render(<CapturePage />);
    const downloads = screen.getAllByRole('link', { name: /download for windows/i });
    expect(downloads).toHaveLength(2);
    for (const a of downloads) expect(a).toHaveAttribute('href', 'https://github.com/MightyOwl4/star-citizen-bosun/releases/latest');
    const firstSection = screen.getByRole('heading', { name: 'What it does' });
    // DOCUMENT_POSITION_FOLLOWING: the heading comes after the first button
    expect(downloads[0].compareDocumentPosition(firstSection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // the fine print (SmartScreen, SHA-256) is one click away from the top
    expect(screen.getByRole('link', { name: /what to expect/i })).toHaveAttribute('href', '#get-it');
    expect(screen.getByRole('heading', { name: 'Get it' })).toHaveAttribute('id', 'get-it');
  });

  it('sends rough edges to the support Discord, the one place players use', () => {
    render(<CapturePage />);
    expect(screen.getByRole('link', { name: /support discord/i })).toHaveAttribute(
      'href',
      expect.stringContaining('discord.gg'),
    );
    expect(screen.queryByRole('link', { name: /issue tracker/i })).toBeNull();
  });
});
