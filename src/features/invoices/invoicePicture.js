import { useCallback, useState } from 'react';
import { toPng } from 'html-to-image';
import { useToast } from '../../components/Toast';
import { todayLocalStr } from '../../utils/dates';
import { assertPngDataUrlHasVisibleContent, waitForCaptureReady } from '../../utils/imageExport';
import { downloadImage, shareImageFile } from '../../utils/share';

export const PREVIEW_CARD_WIDTH = 460;
const INVOICE_CAPTURE_WIDTH = 440;

const fetchBgBase64 = async () => {
  try {
    const res = await fetch(`${window.location.origin}/invoice-bg.webp`);
    if (!res.ok) return '';
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => resolve('');
      reader.readAsDataURL(blob);
    });
  } catch (e) {
    console.warn('Failed to fetch bg base64', e);
    return '';
  }
};

// Keep the capture node paintable; mobile browsers can skip negative-z/offscreen DOM.
const buildInvoiceCaptureNode = async (sourceEl) => {
  const bgDataUrl = await fetchBgBase64();
  const captureEl = sourceEl.cloneNode(true);
  const whiteCard = captureEl.querySelector('.inv-white-card');

  captureEl.setAttribute('aria-hidden', 'true');
  captureEl.style.cssText = `
    position: fixed !important;
    left: 0 !important;
    top: 0 !important;
    display: block !important;
    width: ${INVOICE_CAPTURE_WIDTH}px !important;
    max-width: ${INVOICE_CAPTURE_WIDTH}px !important;
    min-height: 520px !important;
    padding: 16px 12px !important;
    box-sizing: border-box !important;
    background-color: #eef0d8 !important;
    background-size: cover !important;
    background-position: center !important;
    background-repeat: no-repeat !important;
    border-radius: 0 !important;
    margin: 0 !important;
    overflow: visible !important;
    pointer-events: none !important;
    z-index: 2147483647 !important;
    opacity: 1 !important;
    transform: none !important;
    visibility: visible !important;
  `;
  // Set separately: base64 data URLs contain semicolons that break cssText.
  captureEl.style.backgroundImage = bgDataUrl ? `url(${bgDataUrl})` : 'none';

  if (whiteCard) {
    whiteCard.style.cssText = `
      background: #fff !important;
      border-radius: 16px !important;
      width: 100% !important;
      max-width: 100% !important;
      padding: 28px 20px 24px !important;
      box-shadow: 0 4px 24px rgba(0,0,0,0.10) !important;
      box-sizing: border-box !important;
      margin: 0 !important;
      flex: none !important;
    `;
  }

  document.body.appendChild(captureEl);
  await waitForCaptureReady();
  return captureEl;
};

const renderInvoicePng = async (el) => {
  const captureEl = await buildInvoiceCaptureNode(el);
  try {
    const dataUrl = await toPng(captureEl, {
      pixelRatio: 2,
      backgroundColor: '#eef0d8',
      cacheBust: true,
      skipFonts: true,
      width: INVOICE_CAPTURE_WIDTH,
      height: Math.ceil(captureEl.scrollHeight),
    });
    await assertPngDataUrlHasVisibleContent(dataUrl, 'Invoice image');
    return dataUrl;
  } finally {
    captureEl.remove();
  }
};

// Share or save the picture of the invoice card in `ref`.
export function useInvoicePicture(ref, toName) {
  const toast = useToast();
  const [exporting, setExporting] = useState(false);
  const filename = `Invoice_${toName || 'invoice'}_${todayLocalStr()}.png`;

  const run = useCallback(async (send, failed) => {
    if (!ref.current || exporting) return;
    setExporting(true);
    try {
      await send(await renderInvoicePng(ref.current));
    } catch (err) {
      console.error(err);
      toast(failed, 'error');
    } finally {
      setExporting(false);
    }
  }, [ref, exporting, toast]);

  const download = useCallback(() => run(dataUrl => {
    downloadImage(dataUrl, filename);
    toast('Invoice saved to gallery!');
  }, 'Download failed. Try again.'), [run, filename, toast]);

  // Native share sheet (Messenger, WhatsApp, etc.)
  const share = useCallback(() => run(async dataUrl => {
    const result = await shareImageFile(dataUrl, filename);
    if (result === 'shared') toast('Invoice shared!');
    else if (result === 'unsupported' || result === 'error') {
      downloadImage(dataUrl, filename);
      toast(result === 'error'
        ? 'Share failed — saved to gallery instead.'
        : 'Share not available — saved to gallery instead.');
    }
  }, 'Share failed. Try again.'), [run, filename, toast]);

  return { exporting, share, download };
}
