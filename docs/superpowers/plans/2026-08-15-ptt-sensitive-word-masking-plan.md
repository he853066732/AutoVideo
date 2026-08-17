# PTT Sensitive Word Masking Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add configurable sensitive-word masking to generated PTT screenshots while preserving usernames and X original content.

**Architecture:** A focused `lib/sensitive-masking.ts` module loads and parses the UTF-8 word list, segments text with special-word precedence, and produces safe mask markup. `lib/renderer.ts` consumes that markup only in generated text layers and embeds the replacement image as a data URL.

**Tech Stack:** TypeScript, Node.js test runner, Playwright HTML screenshots, CSS.

## Global Constraints

- New text files are UTF-8 without BOM.
- `中国`/`中國` becomes a mosaic with visible label `大陆`.
- `台湾`/`台灣` becomes the provided frog image.
- Other configured phrases become unreadable mosaic blocks.
- PTT usernames and X original screenshots stay unchanged.

---

### Task 1: Pure masking behavior

**Files:**
- Create: `tests/sensitive-masking.test.ts`
- Create: `lib/sensitive-masking.ts`

**Interfaces:**
- Produces: `parseBlockedWords(source: string): string[]`
- Produces: `segmentSensitiveText(text: string, blockedWords: string[]): MaskSegment[]`
- Produces: `renderMaskedText(text: string, blockedWords: string[], taiwanImageDataUrl?: string): string`

- [ ] Write tests with literal expected segments for normal phrases, overlapping “独立台湾”, and simplified/traditional special words.
- [ ] Run `node --import tsx --test tests/sensitive-masking.test.ts` and confirm failure because the module is absent.
- [ ] Add a throwing module scaffold and rerun until the test fails on behavior rather than module loading.
- [ ] Implement parsing, interval coverage, special precedence, HTML escaping, and mask markup.
- [ ] Rerun the focused test and confirm all assertions pass.

### Task 2: Configuration and image assets

**Files:**
- Create: `config/blocked-words.txt`
- Create: `assets/masks/taiwan-replacement.jpg`
- Modify: `.env.example`
- Modify: `README.md`

**Interfaces:**
- Consumes: `BLOCKED_WORDS_PATH` and `PTT_TAIWAN_REPLACEMENT_IMAGE` environment variables.
- Produces: project-local defaults when the variables are empty.

- [ ] Normalize the supplied 1034-entry UTF-8 word list into the project configuration without changing entries.
- [ ] Copy the supplied JPEG as the default replacement asset.
- [ ] Document the two optional path overrides and the PTT/X masking boundary.
- [ ] Re-read the files as strict UTF-8 and verify the source and project word counts match.

### Task 3: Renderer integration

**Files:**
- Modify: `lib/renderer.ts`

**Interfaces:**
- Consumes: `loadSensitiveMaskingConfig()` and `renderMaskedText()` from the masking module.
- Produces: masked PTT poster/comment screenshots and masked generated X translation layers.

- [ ] Load the configuration once per render operation.
- [ ] Replace PTT title/body/comment `textContent` or plain escaping with safe mask markup.
- [ ] Keep author/user fields and X original screenshot/original comments untouched.
- [ ] Add CSS for plain mosaic, “大陆” label, and Taiwan image replacement.
- [ ] Run the focused and full tests.

### Task 4: Visual and release verification

**Files:**
- Verify: `public/generated/<candidate-id>/poster.png`
- Verify: `public/generated/<candidate-id>/comments/comment-001.png`

**Interfaces:**
- Consumes: an existing PTT candidate with temporary test phrases.
- Produces: inspected screenshots and a regenerated video; restores candidate text afterward.

- [ ] Temporarily inject all three mask cases into a copied or restorable candidate record.
- [ ] Render and inspect the poster and first comment page at original resolution.
- [ ] Restore the candidate record and rerender its normal output.
- [ ] Run `npm.cmd test`, `npm.cmd run lint`, and `npm.cmd run build`.
- [ ] Run `git diff --check` plus UTF-8/BOM/replacement-character checks.
