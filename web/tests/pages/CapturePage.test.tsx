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

  it('tells how to install the optional Tesseract second opinion', () => {
    render(<CapturePage />);
    expect(screen.getByRole('link', { name: 'UB Mannheim' })).toHaveAttribute(
      'href',
      'https://github.com/UB-Mannheim/tesseract/wiki',
    );
    // the one step people miss: the installer leaves PATH alone
    // the backslashes must survive the JSX string literal
    expect(screen.getByText(/;C:\\Program Files\\Tesseract-OCR', 'User'\)/)).toBeInTheDocument();
    expect(screen.getByText('tesseract --version')).toBeInTheDocument();
    expect(screen.getByText('winget install UB-Mannheim.TesseractOCR')).toBeInTheDocument();
  });

  it('puts the download under the pitch, before the long read, and again at the end', () => {
    render(<CapturePage />);
    const downloads = screen.getAllByRole('link', { name: /download for windows/i });
    expect(downloads).toHaveLength(2);
    for (const a of downloads) expect(a).toHaveAttribute('href', expect.stringContaining('bosun-releases'));
    const firstSection = screen.getByRole('heading', { name: 'What it does' });
    // DOCUMENT_POSITION_FOLLOWING: the heading comes after the first button
    expect(downloads[0].compareDocumentPosition(firstSection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // the fine print (SmartScreen, SHA-256) is one click away from the top
    expect(screen.getByRole('link', { name: /what to expect/i })).toHaveAttribute('href', '#get-it');
    expect(screen.getByRole('heading', { name: 'Get it' })).toHaveAttribute('id', 'get-it');
  });
});
