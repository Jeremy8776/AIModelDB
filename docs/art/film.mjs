// Turns steps in the app into a GIF: every frame is a screenshot, and the time it stays is written down, not measured.
// So a slow computer makes the same film. Needs ffmpeg.
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CACHE } from './app.mjs';

/** Time between two frames while something moves. */
const STEP = 40;

/** A mouse pointer. A screenshot does not show the real one. */
function drawPointer() {
    const pointer = document.createElement('div');
    pointer.id = 'readme-pointer';
    pointer.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;width:22px;height:30px';
    pointer.innerHTML = '<svg width="22" height="30" viewBox="0 0 15 21"><path d="M1 1v16l3.8-3.6 2.6 6.2 2.6-1.1-2.6-6H13z" fill="#fff" stroke="#000" stroke-width="1.2" stroke-linejoin="round"/></svg>';
    document.body.append(pointer);
}

export class Film {
    #frames = [];
    #at = { x: 0, y: 0 };

    /** `clip` is the part of the window to film, in window pixels. The default is all of it. */
    constructor(page, name, { clip, pointer = true } = {}) {
        Object.assign(this, { page, name, clip, pointer });
        this.folder = `${CACHE}${name}/`;
        rmSync(this.folder, { recursive: true, force: true });
        mkdirSync(this.folder, { recursive: true });
    }

    async start(x, y) {
        if (this.pointer) await this.page.evaluate(drawPointer);
        await this.#place(x, y);
    }

    async #place(x, y) {
        this.#at = { x, y };
        await this.page.mouse.move(x, y);
        if (this.pointer) {
            await this.page.evaluate(([left, top]) => {
                document.getElementById('readme-pointer').style.transform = `translate(${left}px, ${top}px)`;
            }, [x, y]);
        }
    }

    /** One frame of what is on the page now, for this many milliseconds. */
    async hold(ms) {
        const image = await this.page.screenshot({ clip: this.clip, caret: 'initial' });
        const last = this.#frames.at(-1);
        if (last && last.image.equals(image)) last.ms += ms;
        else this.#frames.push({ image, ms });
    }

    /** Moves the pointer to the middle of a thing, or to a point in it, with a soft start and end. */
    async point(locator, { ms = 600, dx = 0.5, dy = 0.5 } = {}) {
        const box = await locator.boundingBox();
        if (!box) throw new Error(`${this.name}: nothing to point at`);
        const from = this.#at;
        const to = { x: box.x + box.width * dx, y: box.y + box.height * dy };
        const steps = Math.round(ms / STEP);
        for (let n = 1; n <= steps; n++) {
            const part = (1 - Math.cos(Math.PI * n / steps)) / 2;
            await this.#place(Math.round(from.x + (to.x - from.x) * part), Math.round(from.y + (to.y - from.y) * part));
            await this.hold(STEP);
        }
    }

    /** Moves the camera: `clip` slides so that its left side is at `x`. */
    async pan(x, ms = 480) {
        const from = this.clip.x;
        const steps = Math.round(ms / (STEP * 1.5));
        for (let n = 1; n <= steps; n++) {
            this.clip = { ...this.clip, x: Math.round(from + (x - from) * (1 - Math.cos(Math.PI * n / steps)) / 2) };
            await this.hold(STEP * 1.5);
        }
    }

    /** Scrolls a box down until `target` is `gap` pixels under its top. */
    async scroll(box, target, gap = 16, ms = 720) {
        const from = await box.evaluate(element => element.scrollTop);
        const way = (await target.boundingBox()).y - (await box.boundingBox()).y - gap;
        const steps = Math.round(ms / (STEP * 1.5));
        for (let n = 1; n <= steps; n++) {
            await box.evaluate((element, top) => { element.scrollTop = top; }, from + way * (1 - Math.cos(Math.PI * n / steps)) / 2);
            await this.hold(STEP * 1.5);
        }
    }

    async click() {
        await this.page.mouse.click(this.#at.x, this.#at.y);
    }

    async type(text, ms = 80) {
        for (const letter of text) {
            await this.page.keyboard.type(letter);
            await this.hold(letter === ' ' ? ms * 2 : ms);
        }
    }

    get seconds() {
        return this.#frames.reduce((sum, frame) => sum + frame.ms, 0) / 1000;
    }

    /** Writes the GIF next to this script. It repeats for ever. */
    save({ width } = {}) {
        const list = this.#frames.map(({ image, ms }, n) => {
            const file = `${String(n).padStart(4, '0')}.png`;
            writeFileSync(this.folder + file, image);
            return `file '${file}'\nduration ${ms / 1000}`;
        });
        writeFileSync(`${this.folder}list.txt`, `ffconcat version 1.0\n${list.join('\n')}\n`);
        const target = fileURLToPath(new URL(`${this.name}.gif`, import.meta.url));
        const size = width ? `scale=${width}:-2:flags=lanczos,` : '';
        execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-i', 'list.txt', '-fps_mode', 'passthrough', '-filter_complex',
            `${size}split[a][b];[a]palettegen=max_colors=128:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle`,
            '-final_delay', String(Math.round(this.#frames.at(-1).ms / 10)), target], { cwd: this.folder, stdio: 'inherit' });
        console.log(`${this.name}.gif: ${this.seconds.toFixed(1)} s, ${this.#frames.length} frames, ${Math.round(statSync(target).size / 1024)} KB`);
    }
}
