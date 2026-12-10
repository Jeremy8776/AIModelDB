import { describe, it, expect } from 'vitest';
import { isVideoUrl } from './media';

describe('isVideoUrl', () => {
    it('accepts the three video extensions', () => {
        expect(isVideoUrl('https://cdn.example.com/a.mp4')).toBe(true);
        expect(isVideoUrl('https://cdn.example.com/a.webm')).toBe(true);
        expect(isVideoUrl('https://cdn.example.com/a.mov')).toBe(true);
    });

    it('treats images and extension-less URLs as not video', () => {
        expect(isVideoUrl('https://cdn.example.com/a.png')).toBe(false);
        expect(isVideoUrl('https://cdn.example.com/a')).toBe(false);
        expect(isVideoUrl('')).toBe(false);
    });

    it('matches only on the end of the string', () => {
        expect(isVideoUrl('https://cdn.example.com/a.mp4?width=450')).toBe(false);
        expect(isVideoUrl('https://cdn.example.com/a.mp4.jpg')).toBe(false);
    });
});
