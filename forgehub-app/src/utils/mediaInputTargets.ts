export type MediaInputKind = "image" | "video" | "audio";

export type PickerReturnMode =
  | "workflows"
  | "outputs"
  | "history"
  | "editor"
  | "translate"
  | "wildcards"
  | "runpod"
  | "studio";

export interface MediaInputTarget {
  paramKey: string;
  label: string;
  kind: MediaInputKind;
  max: number;
  currentCount: number;
  slotIndex?: number;
}

export interface OutputPickerTarget {
  paramKey: string;
  label: string;
  kind: MediaInputKind;
  max: number;
  slotIndex?: number;
  returnMode: PickerReturnMode;
}

export interface UseAsInputTargetOverride {
  paramKey: string;
  slotIndex?: number;
  skipContinueModal?: boolean;
}

export interface MediaInputTargetsByKind {
  image: MediaInputTarget[];
  video: MediaInputTarget[];
  audio: MediaInputTarget[];
}
