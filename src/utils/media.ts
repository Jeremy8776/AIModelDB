/** Media URL helpers shared by the gallery, the lightbox and the image context menu. */

const VIDEO_EXTENSIONS = ['.mp4', '.webm', '.mov'];

/**
 * True when the URL ends in a video extension the app plays in a <video> tag.
 * The match is on the raw end of the string, so a URL with a query string
 * after the extension counts as an image (existing behaviour).
 */
export function isVideoUrl(url: string): boolean {
    return VIDEO_EXTENSIONS.some((ext) => url.endsWith(ext));
}
