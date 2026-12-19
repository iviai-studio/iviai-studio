# Plan: Hybrid Multi-Slot Output Picker & Video Keyframe Capture

## 1. Problem Diagnosis

Previously, every action that sent media from the Outputs window to a workflow (*Use as input*, *Set current frame*, *Set last frame*) converged on `useAsInput` in `forgehub-app/src/App.tsx`, which resolved the target field via `.find()`:

- `imageParam = (workflow?.parameters || []).find((p) => p.type === "images")`
- `audioParam = (workflow?.parameters || []).find((p) => p.type === "audio")`
- `videoParam = (workflow?.parameters || []).find((p) => p.type === "video")`

In workflows with multiple parameters of the same type (such as `MiniMaxH3-TwoPass-V2` with `images`, `start_image`, and `end_image`; `MiniMaxH3-TwoPass-R2VA` with `images` and `start_image`; and `LTX25-Director` with positional `images[idx]` keyframes), any selection made from Outputs always landed on the first matching parameter.

---

## 2. Chosen Solution: Hybrid Approach (Pull + Push)

Combines **Pull** (initiated from the form slot) and **Push** (initiated from Outputs, Lightbox, Library, or Context Menu) on top of a single `useAsInput(file, remoteUrl?, targetOverride?)` handler:

1. **Pull Flow (Dual Button on Slot):**
   - On `RecipeForm` `images` fields, the single upload button is replaced by a dual tile with two sibling actions: **Disk** (local file upload) and **Outputs** (opens Outputs in *Picking Mode* bound to that exact field).
   - On `RecipeForm` `video` and `audio` fields, a compact **Outputs** button is added next to the disk upload button.
   - In `DirectorStoryboardEditor`, each per-scene keyframe slot lets the user choose between Disk and Outputs (including video frame capture) without affecting other scenes.
   - For `images` fields with `max > 1` (e.g., `images` up to 3):
     - Clicking a card opens a **Continue modal** when `newCount < max`, asking whether to **Continue selecting** or **Finish and return**.
     - Clicking the card's `ImageDown` action passes `skipContinueModal: true` to insert directly and stay in the Outputs picker with a progress toast until `max` is reached, then automatically finishes and returns.
     - Reaching `max` (or `max === 1` / positional keyframes) finishes and returns automatically.
2. **Images & Video Keyframe Support:**
   - When *Picking Mode* is opened for an image field (`kind === "image"`), Outputs shows both images and videos (disabling audio): clicking an image selects it directly; clicking a video opens `OutputLightbox` so the user can capture the **current frame** or **last frame** directly into the target slot.
3. **Push Flow (Initiated from Outputs):**
   - When `pickerTarget === null` and the active workflow has only 1 compatible field, the action remains **1-click direct**.
   - When the workflow has **multiple compatible fields**, *Use as input* and *Capture frame* buttons (in `OutputsGallery`, `OutputLightbox`, `OutputsLibraryView`, and `MediaContextMenu`) display a Portal-rendered target selector (`InputTargetMenu`) listing each destination with its current occupancy (`currentCount/max`).
4. **Multi-Image Drag-and-Drop Reordering:**
   - In `RecipeForm`, `images` fields with `max > 1` and 2+ images support drag-and-drop reordering with a vertical `before`/`after` insertion bar and MIME isolation (`application/x-forgehub-slot-reorder`) so OS file drop upload is never triggered.

---

## 3. Impacted Files

- `forgehub-app/src/utils/mediaInputTargets.ts`: shared types (`MediaInputKind`, `MediaInputTarget`, `OutputPickerTarget`, `UseAsInputTargetOverride`, `MediaInputTargetsByKind`).
- `forgehub-app/src/i18n.ts`: new keys across all 4 locales (`en`, `it`, `es`, `pt`).
- `forgehub-app/src/App.tsx`: `mediaInputTargets`, `outputPickerTarget`, `continuePickModal`, `useAsInput` with `targetOverride`/`slotIndex`/`skipContinueModal`, workflow-change reset, and Workflows left-rail/`Alt+W` sidebar toggle.
- `forgehub-app/src/components/RecipeForm.tsx`: dual **Disk | Outputs** tile on `images`, **Outputs** button on `video`/`audio`, `DirectorStoryboardEditor` keyframe picker prop, and multi-image DnD reordering with `before`/`after` insertion bar.
- `forgehub-app/src/components/DirectorStoryboardEditor.tsx`: per-scene keyframe picking from Disk or Outputs/video frame.
- `forgehub-app/src/components/InputTargetMenu.tsx`: Portal-rendered target selector (`createPortal` to `document.body` with viewport clamping) to avoid `overflow-hidden` card clipping.
- `forgehub-app/src/components/OutputsGallery.tsx`: *Picking Mode* banner, image/video click behavior, preservation when expanding to Library, and multi-slot `InputTargetMenu` on hover.
- `forgehub-app/src/components/OutputLightbox.tsx`: frame capture visibility fix (`referenceKinds?.image`), *Picking Mode* target pill, and multi-slot `InputTargetMenu` in normal mode.
- `forgehub-app/src/components/OutputsLibraryView.tsx`: *Picking Mode* banner and multi-slot `InputTargetMenu` on card hover and inspector.
- `forgehub-app/src/components/MediaContextMenu.tsx`: compatible target list when the workflow has multiple matching fields.
