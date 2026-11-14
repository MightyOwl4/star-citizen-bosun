import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { CapturePage } from '@/pages/CapturePage';

describe('CapturePage', () => {
  it('documents the vision helper as experimental with its setup steps', () => {
    render(<CapturePage />);
    expect(screen.getByRole('heading', { name: /vision helper/i })).toBeInTheDocument();
    // two experimental sections now: the helper and the box scan (042)
    expect(screen.getAllByText('experimental')).toHaveLength(2);
    expect(screen.getByRole('heading', { name: /box scan/i })).toBeInTheDocument();
    expect(screen.getByText(/hover each box tile and hold still/)).toBeInTheDocument();
    // the one model tag that works, and the two settings that keep it lean
    expect(screen.getByText('ollama pull qwen3-vl:8b-instruct')).toBeInTheDocument();
    expect(screen.getByText(/OLLAMA_KEEP_ALIVE/)).toBeInTheDocument();
    expect(screen.getByText(/OLLAMA_CONTEXT_LENGTH/)).toBeInTheDocument();
    // the VRAM honesty line
    expect(screen.getByText(/6\.6 GB of VRAM/)).toBeInTheDocument();
  });

  it('still leads with the download', () => {
    render(<CapturePage />);
    expect(screen.getByRole('link', { name: /download for windows/i })).toHaveAttribute(
      'href',
      expect.stringContaining('bosun-releases'),
    );
  });
});
