/** The browser's print window offers "Enregistrer en PDF". */
export async function savePdf(html: string): Promise<void> {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0';
  document.body.appendChild(frame);
  await new Promise<void>((done) => {
    frame.onload = () => done();
    frame.srcdoc = html;
  });
  frame.contentWindow!.addEventListener('afterprint', () => frame.remove());
  frame.contentWindow!.print();
}
