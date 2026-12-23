// Browser-only operations exercised by Playwright, including permission failures.
export async function shareView(url: string) {
  if (navigator.share) {
    await navigator.share({ url });
    return false;
  }
  await navigator.clipboard.writeText(url);
  return true;
}

export async function imageUrl(svg: string, format: "svg" | "png") {
  let url = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  if (format === "png") {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    canvas.getContext("2d")!.drawImage(image, 0, 0);
    url = canvas.toDataURL("image/png");
  }
  return url;
}
