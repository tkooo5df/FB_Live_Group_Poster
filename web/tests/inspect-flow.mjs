import fs from 'node:fs';

async function main() {
  const code = `(() => {
    // Collect all media items/cards in the project
    const items = Array.from(document.querySelectorAll('.media-item, .asset-tile, [role="button"], mat-card, img.thumbnail'))
      .map((el, i) => {
        const thumb = el.tagName === 'IMG' ? el.src : el.querySelector('img')?.src || '';
        const title = (el.innerText || el.textContent || '').trim().replace(/\\s+/g, ' ');
        return { index: i, tag: el.tagName, thumb, title: title.slice(0, 60) };
      })
      .filter(it => it.thumb);

    // Check project URL
    return {
      url: location.href,
      items
    };
  })()`;

  const res = await fetch('http://127.0.0.1:3737/api/browser/interact', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'eval', text: code })
  });
  console.log('PROJECT MEDIA:\n', JSON.stringify((await res.json()).evalRes, null, 2));
}

main().catch(console.error);
