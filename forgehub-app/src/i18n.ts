import { createContext, useContext } from "react";

export type Language = "en" | "it" | "es" | "pt";

export const LANGUAGES: Array<{ id: Language; label: string }> = [
  { id: "en", label: "English" },
  { id: "it", label: "Italiano" },
  { id: "es", label: "Español" },
  { id: "pt", label: "Português" },
];

const LANG_KEY = "forgehub.lang";

export function getStoredLang(): Language {
  const v = localStorage.getItem(LANG_KEY);
  return v === "it" || v === "es" || v === "pt" ? v : "en";
}

export function storeLang(l: Language) {
  localStorage.setItem(LANG_KEY, l);
}

export interface Translations {
  appName: string;
  tagline: string;
  language: string;

  // App chrome
  execute: string;
  outputsTitle: string;
  hideOutputs: string;
  showOutputs: string;
  zoomIn: string;
  zoomOut: string;
  zoomReset: string;
  settingsTabAbout: string;
  aboutSectionTitle: string;
  aboutDerivedFrom: string;
  aboutLicenseSummary: string;
  aboutLicenseTab: string;
  aboutNoticeTab: string;
  aboutCopy: string;
  aboutCopied: string;
  aboutStatusTitle: string;
  outputsHiddenNotice: string;
  filter_all: string;
  filter_image: string;
  filter_video: string;
  filter_audio: string;
  promptAssist: string;
  workflowDoc: string;
  workflowDocTitle: string;
  workflowDocPin: string;
  workflowDocUnpin: string;
  workflowDocToc: string;
  workflowDocCopy: string;
  workflowDocCopied: string;
  workflowDocInsertPrompt: string;
  workflowDocApplyPreset: string;
  workflowDocPresetApplied: string;
  workflowDocLoading: string;
  workflowDocEmpty: string;
  collapseSidebar: string;
  expandSidebar: string;
  settings: string;
  library: string;
  jobsGenerating: string;
  jobsQueued: string;
  jobsDownloading: string;
  jobsHistory: string;
  jobsActive: string;
  jobsCancelAll: string;
  jobsAll: string;
  jobsSuccess: string;
  jobsError: string;
  jobsCancelled: string;
  jobsSearch: string;
  jobsEmpty: string;
  importToForm: string;
  usePromptOnly: string;
  openFullHistory: string;
  fileRemoved: string;
  downloadSize: string;
  execTime: string;
  queueTime: string;
  batchQueueTime: string;
  downloadTime: string;
  totalTime: string;
  parametersLabel: string;
  missingInputsNotice: string;
  workflowMissingNotice: string;
  resetDefaults: string;
  resetDefaultsTitle: string;
  stop: string;
  loadingWorkflows: string;
  outputsEmpty: string;

  // Sidebar
  searchWorkflows: string;
  noWorkflows: string;
  favoritesOnly: string;
  addFavorite: string;
  removeFavorite: string;
  noFavoriteWorkflows: string;
  showAllWorkflows: string;
  workflowsSection: string;
  favoritesOnlyDefaultLabel: string;
  favoritesOnlyDefaultHint: string;
  filterAll: string;
  filterV2: string;
  filterV1: string;
  hideMigratedV1: string;
  ephemeralV2Notice: string;
  categories: { agent: string; video: string; image: string; audio: string; other: string };

  // RecipeForm
  secPrompt: string;
  secEnhancer: string;
  secGeneration: string;
  secPost: string;
  secAdvanced: string;
  sizeAutoHint: string;
  postPassthrough: string;
  qualityCompact: string;
  qualityStandard: string;
  qualityHigh: string;
  secParameters: string;
  enhancerBadge: string;
  enhancerPreviewBtn: string;
  enhancerPreviewing: string;
  enhancerAutoDisabledNote: string;
  enhancerCancel: string;
  enhancerRunningStatus: string;
  enhancerReadyTitle: string;
  enhancerConflictWarning: string;
  enhancerOriginalLabel: string;
  enhancerSuggestedLabel: string;
  enhancerApplyBtn: string;
  enhancerAppendBtn: string;
  enhancerRetryBtn: string;
  enhancerDiscardBtn: string;
  enhancerRestoreOriginalBtn: string;
  enhancerViewOriginalBtn: string;
  enhancerHideOriginalBtn: string;
  enhancerRestoredOriginalLabel: string;
  enhancerPendingBannerRunning: string;
  enhancerPendingBannerReady: string;
  enhancerExecuteRunningConfirm: string;
  enhancerExecuteReadyConfirm: string;
  translatorAutoBackTranslate: string;
  translatorAutoBackTranslateTitle: string;
  seedModeAuto: string;
  seedModeFixed: string;
  seedModeAutoTitle: string;
  seedModeFixedTitle: string;
  seedRollNowTitle: string;
  seedUseImportedOriginal: string;
  seedAutoTag: string;
  enhancerSendImages: string;
  enhancerSendImagesHint: string;
  storyboardVisualBtn: string;
  storyboardRawTextBtn: string;
  storyboardTitle: string;
  storyboardTitleLtx: string;
  storyboardSceneSingular: string;
  storyboardScenePlural: string;
  storyboardEach: string;
  storyboardAuto: string;
  storyboardAddScene: string;
  storyboardSceneBadge: string;
  storyboardScenePlaceholder: string;
  storyboardDurationTitle: string;
  storyboardMoveUp: string;
  storyboardMoveDown: string;
  storyboardRemoveScene: string;
  storyboardReplaceKeyframe: string;
  storyboardUploadKeyframe: string;
  storyboardPickKeyframe: string;
  storyboardClearKeyframe: string;
  storyboardEnhanceAllBtn: string;
  storyboardEnhanceSceneBtn: string;
  storyboardEnhanceAllRunning: string;
  storyboardAllReadyTitle: string;
  storyboardAllApplyBtn: string;
  storyboardRestoreAllBtn: string;
  translatorBtn: string;
  translatorTitle: string;
  balancesRefreshTitle: string;
  balanceRunpodTooltip: string;
  balanceComfyPortalTooltip: string;
  balanceComfyCreditsTooltip: string;
  balanceGTranslateTooltip: string;
  balanceGTranslateOverTooltip: string;
  balanceUnavailable: string;
  translatorSectionTitle: string;
  translatorNativeLang: string;
  translatorNativeAuto: string;
  translatorProvider: string;
  translatorProviderGoogleFree: string;
  translatorProviderGoogleCloud: string;
  translatorProviderGemini: string;
  translatorProviderLlm: string;
  translatorGoogleCloudKey: string;
  translatorGoogleCloudMonthlyChars: string;
  translatorGeminiKey: string;
  translatorGeminiModel: string;
  translatorGeminiModelsRefresh: string;
  translatorGeminiModelCustom: string;
  translatorGeminiModelsLoading: string;
  translatorLlmStatusOk: string;
  translatorLlmStatusMissing: string;
  translatorOpenLlmSettings: string;
  translatorTestBtn: string;
  translatorTesting: string;
  translatorTestOk: string;
  translatorAutoTranslate: string;
  translatorTranslateNow: string;
  translatorApplyBtn: string;
  translatorRevertBtn: string;
  translatorTranslating: string;
  translatorSynced: string;
  translatorPaused: string;
  translatorDivergenceBanner: string;
  translatorDivergenceUpdateNative: string;
  translatorDivergenceKeepNative: string;
  translatorFallbackGoogleFree: string;
  translatorVisualContext: string;
  translatorDirNativeToEn: string;
  translatorDirEnToNative: string;
  translatorSaveDefault: string;
  translatorSavedDefault: string;
  translatorPlaygroundTitle: string;
  translatorPlaygroundClear: string;
  translatorPlaygroundInsert: string;
  translatorPlaygroundCollapse: string;
  translatorPlaygroundExpand: string;
  translatorMediaPanelTitle: string;
  translatorMediaEmpty: string;
  translatorFromOutputs: string;
  translatorUploadMedia: string;
  translatorDescribeImage: string;
  translatorDescribingImage: string;
  translatorDescribeImageTooltip: string;
  translatorInsertRef: string;
  translatorNativePromptLabel: string;
  translatorFloatMode: string;
  translatorModalMode: string;
  history: string;
  historyLoading: string;
  historyEmpty: string;
  noPrompt: string;
  promptTrace: string;
  traceFills: string;
  traceBody: string;
  uploadVideo: string;
  changeVideo: string;
  uploadAudio: string;
  changeAudio: string;
  noParams: string;

  // Outputs gallery
  selectMultiple: string;
  exitSelection: string;
  selectAll: string;
  deselectAll: string;
  downloadZip: string;
  download: string;
  cancel: string;
  delete: string;
  deleting: string;
  useAsInput: string;
  outputsEmptyLib: string;
  previous: string;
  next: string;
  capturing: string;
  setCurrentFrame: string;
  setLastFrame: string;
  useAsRef: string;
  uploadFromDisk: string;
  pickFromOutputs: string;
  pickFromOutputsTitle: string;
  pickMediaFromOutputsTitle: string;
  pickerBannerTitle: string;
  pickerBannerImageHint: string;
  pickerBannerMediaHint: string;
  pickerCancel: string;
  pickerCaptureFrameBadge: string;
  pickerContinueTitle: string;
  pickerContinueBody: string;
  pickerContinueAction: string;
  pickerFinishAction: string;
  useAsInputChooseTarget: string;
  useAsInputAddedToast: string;
  openViewer: string;
  generationDetails: string;
  toggleDetails: string;
  copy: string;
  copied: string;
  promptApplied: string;
  noJobMetadata: string;
  embeddedMetaBadge: string;
  inputsUsed: string;
  jobOutputs: string;
  openInHistory: string;
  removeFromHistory: string;
  removeFromHistoryConfirm: string;
  promptLabel: string;
  expandedPromptLabel: string;
  fileSizeLabel: string;
  createdAtLabel: string;
  galleryModeLabel: string;
  galleryModeContinuous: string;
  galleryModePaged: string;
  galleryPageSize: string;
  loadMore: string;
  loadingMore: string;
  pageOf: string;
  prevPage: string;
  nextPage: string;
  repeatCountTitle: string;
  batchLabel: string;
  batchStopRemaining: string;
  batchStopRemainingTitle: string;
  batchSettingsLabel: string;
  batchConcurrencyLabel: string;
  batchConfirmLabel: string;
  batchConfirmHint: string;
  batchConfirmPrompt: string;

  // Settings
  runpodServerless: string;
  apiKey: string;
  apiKeySet: string;
  getApiKey: string;
  endpointId: string;
  detect: string;
  detecting: string;
  noEndpoints: string;
  pickEndpoint: string;
  switchEndpoint: string;
  refreshEndpoints: string;
  openRunpodSettings: string;
  endpointNotInList: string;
  endpointNotSet: string;
  chatLlm: string;
  service: string;
  openaiCompat: string;
  selectModel: string;
  customModel: string;
  saveKeyHint: string;
  runpodKeyHint: string;
  s3Section: string;
  s3ModeLabel: string;
  s3ModeAuto: string;
  s3ModeRunpodVolume: string;
  s3ModeCloudflareR2: string;
  s3ModeOff: string;
  s3EndpointUrl: string;
  s3BucketName: string;
  s3Region: string;
  s3CleanupAfterDownload: string;
  s3TestConnection: string;
  s3Testing: string;
  s3TestOk: string;
  s3DedicatedVolumePick: string;
  s3RefreshVolumes: string;
  s3NoS3Volumes: string;
  s3OffHint: string;
  s3Hint: string;
  s3AccessId: string;
  s3AccessSecret: string;
  s3Volume: string;
  s3Datacenter: string;
  s3Detect: string;
  s3Detecting: string;
  s3AutoFilled: string;
  s3NoVolume: string;
  s3EndpointNotFound: string;
  save: string;
  saving: string;
  close: string;

  // Settings layout & RunPod concurrency
  settingsGroupLocal: string;
  settingsGroupRemote: string;
  settingsTabLocal: string;
  settingsTabStorage: string;
  settingsTabRunpod: string;
  settingsTabComfyCloud: string;
  comfyCloudTitle: string;
  comfyCloudBaseUrl: string;
  comfyCloudBaseUrlHint: string;
  comfyCloudSendPartnerKey: string;
  comfyCloudSendPartnerKeyHint: string;
  comfyCloudCustomHostKeyWarning: string;
  studioPartnerKeyLabel: string;
  studioPartnerKeyInherit: string;
  studioPartnerKeyEnabled: string;
  studioPartnerKeyDisabled: string;
  comfyCloudRemoteCleanup: string;
  comfyCloudRemoteCleanupHint: string;
  remoteCleanupOff: string;
  remoteCleanupOutputs: string;
  remoteCleanupAll: string;
  studioRemoteCleanupLabel: string;
  studioRemoteCleanupInherit: string;
  studioRemoteCleanupHint: string;
  comfyCloudTestConn: string;
  comfyCloudTesting: string;
  comfyCloudConnected: string;
  comfyCloudGetKey: string;
  settingsTabLlm: string;
  settingsUnsavedChanges: string;
  settingsLocalAutoSaved: string;
  settingsStatusConfigured: string;
  settingsStatusKeyMissing: string;
  batchConfirmSection: string;
  appUpdatesSection: string;
  runpodConcurrencySection: string;
  runpodHealthReady: string;
  runpodHealthInit: string;
  runpodHealthThrottled: string;
  runpodHealthOffline: string;
  runpodHealthOnline: string;
  runpodPodStart: string;
  runpodPodStop: string;
  runpodPodRestart: string;
  runpodPodAutoStop: string;
  runpodPodClearAutoStop: string;
  runpodOpenComfyUi: string;
  runpodPodStoppedHint: string;
  runpodWorkersMinLabel: string;
  runpodWorkersMaxLabel: string;
  runpodIdleTimeoutLabel: string;
  runpodExecTimeoutLabel: string;
  runpodScalerTypeLabel: string;
  runpodScalerValueLabel: string;
  runpodApplyConfig: string;
  runpodApplyingConfig: string;
  runpodApplyConfigDone: string;
  runpodPurgeQueue: string;
  runpodPurgeQueueConfirm: string;
  runpodPurgeQueueDone: string;
  runpodPresetEconomy: string;
  runpodPresetInteractive: string;
  runpodPresetBatch: string;
  runpodPodControlTitle: string;
  livePreviewTitle: string;
  livePreviewDownload: string;
  livePreviewAbort: string;
  livePreviewEmpty: string;
  modeRunpod: string;
  runpodCenterCompute: string;
  runpodCenterLogs: string;
  runpodCenterVolumes: string;
  runpodFreeVram: string;
  runpodTerminatePod: string;
  livePreviewToggleLabel: string;
  livePreviewComfyCloudHint: string;
  livePreviewStudioTitle: string;
  livePreviewStudioMode: string;
  livePreviewStudioSampler: string;
  livePreviewStudioTaehv: string;
  livePreviewStudioDefaultOn: string;
  stageQueued: string;
  stageMedia: string;
  stageExecuting: string;
  stageDownload: string;
  runpodNewCompute: string;
  runpodModalCreatePod: string;
  runpodModalCreateServerless: string;
  runpodModalCreatePopulate: string;
  runpodPresetPodGpu: string;
  runpodPresetPodCpu: string;
  runpodPresetPopulate: string;
  runpodPresetServerless: string;
  runpodPresetsLabel: string;
  runpodNameLabel: string;
  runpodDockerImageLabel: string;
  runpodDockerCustomToggle: string;
  runpodDockerListToggle: string;
  runpodDockerLoading: string;
  runpodVolumeSection: string;
  runpodNewVolumeBtn: string;
  runpodNoVolumeOption: string;
  runpodVolumeNamePlaceholder: string;
  runpodVolumeMinGbError: string;
  runpodDatacenterLabel: string;
  runpodDatacenterGpuAvail: string;
  runpodDatacenterCpuAvail: string;
  runpodNoCpuTag: string;
  runpodDcNoCpuWarning: string;
  runpodDcNoCpuCheapestGpu: string;
  runpodPopulateGpuFallbackWarn: string;
  runpodPopulateGpuCostWarn: string;
  runpodPopulateNoGpuAvail: string;
  runpodFinBalanceLabel: string;
  runpodFinBurnLabel: string;
  runpodFinRunwayLabel: string;
  runpodFinRunwayWarn: string;
  runpodFinRunwayCrit: string;
  runpodFinStorageOnly: string;
  runpodFinTopUpBtn: string;
  runpodFinDaysShort: string;
  runpodFinOverYear: string;
  runpodServerlessVolumeRequired: string;
  runpodCreateVolumeNowBtn: string;
  runpodEphemeralBadge: string;
  runpodEphemeralPodWarn: string;
  runpodEphemeralProfileRequired: string;
  runpodPodAddModelsBtn: string;
  runpodPodDownloadModelsBtn: string;
  podPreparingBanner: string;
  podUnavailableTooltip: string;
  openRunpodControlCenterBtn: string;
  settingsNavRunpodControl: string;
  noRunpodEndpointBanner: string;
  noRunpodEndpointTooltip: string;
  podOfflineBanner: string;
  podFailedBanner: string;
  runpodHighPerfBadge: string;
  runpodVolumeEstMonthly: string;
  runpodVolumeTypeRegional: string;
  runpodVolumeTypeGlobal: string;
  runpodGlobalVolumesTitle: string;
  runpodGlobalVolumeHint: string;
  runpodGlobalVolumeNamePlaceholder: string;
  runpodGlobalVolumeEmpty: string;
  runpodVolumeExtendBtn: string;
  runpodVolumeRenameBtn: string;
  runpodVolumeDeleteBtn: string;
  runpodVolumeInUseBadge: string;
  runpodVolumeExtendIrreversible: string;
  runpodVolumeExtendPrompt: string;
  runpodVolumeDeleteConfirm: string;
  runpodVolumeInUseWarning: string;
  runpodVolumeSaveBtn: string;
  runpodDeleteServerlessConfirm: string;
  runpodHardwareLabel: string;
  runpodAvailInRegion: string;
  runpodAvailGlobal: string;
  runpodLoadingHardware: string;
  runpodUnavailable: string;
  runpodOutOfCapacity: string;
  runpodGenLatest: string;
  runpodGenPrevious: string;
  runpodGenAll: string;
  runpodWorkerPriority: string;
  runpodPriorityAvailability: string;
  runpodPriorityLeastVram: string;
  runpodPriorityMostVram: string;
  runpodPriorityLowestCost: string;
  runpodReadOnlyLabel: string;
  runpodAutoPopulateLabel: string;
  runpodAutoTerminateLabel: string;
  runpodShowPorts: string;
  runpodHidePorts: string;
  runpodExposedPorts: string;
  runpodEnableFlashboot: string;
  runpodProfilesSection: string;
  runpodProfilesServerlessHint: string;
  runpodProfilesPodHint: string;
  runpodProfilesPopulateHint: string;
  runpodEstimatedLabel: string;
  runpodExceedsVolume: string;
  runpodCreateAction: string;
  runpodCreatingAction: string;
  runpodStartPopulateAction: string;
  runpodPopulateVolumeBtn: string;
  runpodPopulateMonitorTitle: string;
  runpodPopulateCancelBtn: string;
  runpodImageRequiredError: string;
  runpodVolumeRequiredPopulateError: string;
  runpodMaintOptionsTitle: string;
  runpodLogsTargetLabel: string;
  runpodLogsWorkerLabel: string;
  runpodLogsNoWorkers: string;
  runpodLogsNoTarget: string;
  runpodLogsFilterPlaceholder: string;
  runpodLogsAutoScroll: string;
  runpodLogsRefresh: string;
  runpodLogsClear: string;
  runpodLogsCopy: string;
  runpodLogsDownload: string;
  runpodLogsStopStream: string;
  runpodLogsEmpty: string;
  runpodLogsOpenBtn: string;
  runpodNewPod: string;
  runpodNewServerless: string;
  runpodCpuMaintPod: string;
  runpodLiveStream: string;
  runpodUpdateModels: string;
  runpodModeServerless: string;
  runpodModePod: string;
  runpodRemoteWorkersLabel: string;
  runpodRemoteWorkersBadge: string;
  runpodCheckEndpoint: string;
  runpodMatchRemote: string;
  runpodSetToOne: string;
  runpodPodConcurrencyHint: string;
  runpodAboveRemoteHint: string;
  runpodHighConcurrencyHint: string;
  runpodRemoteScaleTitle: string;
  runpodRemoteScaleHint: string;
  runpodSyncLocalCheckbox: string;
  runpodApplyRemoteWorkers: string;
  runpodApplyingRemoteWorkers: string;
  runpodApplyRemoteConfirm: string;
  runpodApplyRemoteDone: string;

  // Data storage directory
  dataDirSection: string;
  dataDirActive: string;
  dataDirInputLabel: string;
  dataDirPlaceholder: string;
  dataDirBrowse: string;
  dataDirApply: string;
  dataDirApplying: string;
  dataDirResetDefault: string;
  dataDirCopySettings: string;
  dataDirCopySettingsHint: string;
  dataDirChangedNotice: string;
  dataDirSourceDefault: string;
  dataDirSourceCustom: string;
  dataDirSourceCli: string;
  dataDirSourceEnv: string;
  dataDirSourceFallback: string;
  dataDirCliHint: string;
  dataDirFallbackBanner: string;
  dataDirFallbackReason: string;
  dataDirOpenSettings: string;

  // Storage cleanup
  storageCleanupButton: string;
  storageCleanupTitle: string;
  storageCleanupWarning: string;
  storageCleanupBaseDir: string;
  storageCleanupLoading: string;
  storageCleanupOutputs: string;
  storageCleanupUploads: string;
  storageCleanupThumbs: string;
  storageCleanupDatabase: string;
  storageCleanupDatabaseDetail: string;
  storageCleanupSettings: string;
  storageCleanupTotal: string;
  storageCleanupPreservedHint: string;
  storageCleanupKeepSettings: string;
  storageCleanupKeepSettingsHint: string;
  storageCleanupActiveBlocked: string;
  storageCleanupConfirmLabel: string;
  storageCleanupConfirmPlaceholder: string;
  storageCleanupConfirmButton: string;
  storageCleanupRunning: string;
  storageCleanupDone: string;
  storageCleanupSkipped: string;
  storageCleanupFilesCount: string;

  // Updates
  updateAvailable: string;
  updateIgnoreVersion: string;
  updateIgnoredNotice: string;
  updateDismissedNotice: string;
  updateWhatsNew: string;
  updateInstallNow: string;
  updateManualDownload: string;
  updateDownloading: string;
  updateVerifying: string;
  updateRestarting: string;
  updateActiveJobsWarning: string;
  updateAutoCheckLabel: string;
  updateAutoCheckDesc: string;
  updateLater: string;
  updateNoNotes: string;
  updateDownload: string;
  updateDetails: string;
  updateCheck: string;
  updateUpToDate: string;
  updateNoReleases: string;
  updateFailed: string;

  // Wildcard textarea / chat
  promptPlaceholder: string;
  browseOptions: string;
  typePlaceholder: string;
  send: string;

  // Legacy keys kept for ChatDrawer compatibility
  backendUrl: string;
  backendUrlHint: string;
  chatModel: string;
  backendGguf: string;
  backendHf: string;
  model: string;
  maxTokens: string;
  temperature: string;
  enableThinking: string;
  noWorkflowSelected: string;
  welcomeTitle: string;
  welcomeBody: string;
  userInitial: string;
  assistantInitial: string;
  thinking: string;
  placeholder: string;
  addImage: string;
  output: string;
  thinkingStatus: string;
  errorPrefix: string;

  // Library & mode switcher (Phase 1)
  modeWorkflows: string;
  modeOutputs: string;
  expandToLibrary: string;
  collapseToCompact: string;
  chatEmptyHint: string;
  chatUseAsPrompt: string;
  expandHistory: string;
  selectJobHint: string;
  copyPrompt: string;
  copyError: string;
  librarySearchPlaceholder: string;
  libraryFavorites: string;
  libraryAllMedia: string;
  libraryWorkflowsFilter: string;
  libraryUnlinkedOutputs: string;
  librarySubfoldersFilter: string;
  libraryRootFolder: string;
  libraryDateFilter: string;
  libraryDateAll: string;
  libraryDateToday: string;
  libraryDate7d: string;
  libraryDate30d: string;
  librarySortNewest: string;
  librarySortOldest: string;
  librarySortLargest: string;
  librarySortName: string;
  librarySortFavorites: string;
  libraryReindex: string;
  libraryReindexing: string;
  libraryReindexDone: string;
  libraryClearFilters: string;
  libraryNoResults: string;
  libraryStorageUsage: string;
  librarySelectHint: string;
  libraryInspectorToggle: string;
  libraryFavoriteAdd: string;
  libraryFavoriteRemove: string;
  libraryBatchFavorite: string;
  libraryBatchUnfavorite: string;
  libraryDeleteFavoritesConfirm: string;
  libraryOpenFullscreen: string;

  // Library & Lightbox Phase 2
  libraryCollections: string;
  libraryNewCollection: string;
  libraryCollectionNamePlaceholder: string;
  libraryRenameCollection: string;
  libraryDeleteCollectionConfirm: string;
  libraryNoCollections: string;
  libraryAddToCollection: string;
  libraryRemoveFromCollection: string;
  libraryTags: string;
  libraryAddTag: string;
  libraryAddTagPlaceholder: string;
  libraryBatchAddTag: string;
  libraryNotes: string;
  libraryNotesPlaceholder: string;
  libraryNotesSaved: string;
  libraryLayoutGrid: string;
  libraryLayoutMasonry: string;
  libraryDensitySmall: string;
  libraryDensityMedium: string;
  libraryDensityLarge: string;
  libraryGroupByDate: string;
  libraryHoverPreview: string;
  libraryDateGroupToday: string;
  libraryDateGroupYesterday: string;
  libraryDateGroupThisWeek: string;
  libraryDateGroupThisMonth: string;
  lightboxZoomIn: string;
  lightboxZoomOut: string;
  lightboxZoomReset: string;
  lightboxPrevFrame: string;
  lightboxNextFrame: string;
  lightboxLoop: string;
  lightboxSpeed: string;

  // Batch curation panel
  libraryBatchEdit: string;
  libraryBatchTitle: string;
  libraryBatchSummary: string;
  libraryBatchTagsApplyAll: string;
  libraryBatchTagsRemoveAll: string;
  libraryBatchNotesCount: string;
  libraryBatchNotesAppend: string;
  libraryBatchNotesReplace: string;
  libraryBatchNotesClear: string;
  libraryBatchNotesClearConfirm: string;
  libraryBatchNotesReplaceWarn: string;
  libraryBatchApplyNotes: string;
  libraryBatchCreateAndAdd: string;
  libraryBatchApplied: string;

  // Date timeline & range search
  libraryDateCustom: string;
  libraryDateFrom: string;
  libraryDateTo: string;
  libraryTimelineCalendar: string;
  libraryTimelineAllDates: string;
  libraryTimelineNoDates: string;
  libraryTimelineFilterMonth: string;
  libraryTimelineModeDay: string;
  libraryTimelineModeRange: string;
  libraryTimelineRangeHint: string;
  libraryTimelinePrevMonth: string;
  libraryTimelineNextMonth: string;
  libraryGroupIsolate: string;
  libraryGroupSelect: string;
  libraryGroupDeselect: string;
  librarySearchDateHint: string;

  // Phase 3: Compare A/B, Reveal, Rename, Export, Cleanup protection
  libraryCompare: string;
  compareTitle: string;
  compareSideBySide: string;
  compareSplitSlider: string;
  compareSwap: string;
  compareOnlyDiffs: string;
  compareMetadataDiff: string;
  compareNoDiffs: string;
  compareField: string;
  comparePlaySync: string;
  comparePauseSync: string;
  compareRestartSync: string;
  compareFileSize: string;
  compareCreated: string;
  compareWorkflow: string;
  compareElapsed: string;
  compareCost: string;
  comparePrompt: string;
  compareExpandedPrompt: string;
  libraryShowInFolder: string;
  libraryOpenOutputsFolder: string;
  libraryRename: string;
  libraryRenamePlaceholder: string;
  libraryRenameError: string;
  libraryExport: string;
  exportTitle: string;
  exportScope: string;
  exportScopeSelected: string;
  exportScopeFavorites: string;
  exportScopeCollection: string;
  exportDestLabel: string;
  exportDestPlaceholder: string;
  exportBrowse: string;
  exportIncludeMeta: string;
  exportConflictLabel: string;
  exportConflictSkip: string;
  exportConflictRename: string;
  exportStart: string;
  exportRunning: string;
  exportDone: string;
  exportOpenDest: string;
  storageCleanupPreserveFavorites: string;
  storageCleanupPreserveFavoritesHint: string;
  storageCleanupFavoritesBadge: string;
  storageCleanupPreservedDone: string;
  libraryCleanupPreset: string;
  libraryExcludeFavoritesChip: string;

  // Video Editor
  modeEditor: string;
  modeStudio: string;
  studioEditMeta: string;
  studioCloneToCustom: string;
  studioTabCustom: string;
  studioTabClone: string;
  studioTabComfy: string;
  studioTabImport: string;
  studioSave: string;
  studioSaveAndRun: string;
  studioSync: string;
  studioDelete: string;
  studioDeleteRemoteConfirm: string;
  studioNodesTitle: string;
  studioParamsTitle: string;
  studioPreviewTitle: string;
  studioJsonMode: string;
  studioVisualMode: string;
  studioNoSelection: string;
  studioDownloadAndEdit: string;
  studioImportedBadge: string;
  studioDropJsonHint: string;
  studioWidgetLabel: string;
  studioRoleLabel: string;
  studioRoleNone: string;
  studioRolePrimaryPrompt: string;
  studioRolePromptModifier: string;
  studioRoleRandomSeed: string;
  studioRoleEnhancerToggle: string;
  studioRoleBypassToggle: string;
  studioRoleMediaImage: string;
  studioRoleMediaVideo: string;
  studioRoleMediaAudio: string;
  studioRoleResolutionSplit: string;
  studioTargetReadonly: string;
  studioChangeBinding: string;
  studioKeyDuplicate: string;
  studioKeyIdLabel: string;
  studioSectionLabel: string;
  studioSetPrimaryPrompt: string;
  studioPrimaryPromptBadge: string;
  studioSearchOptionsPlaceholder: string;
  studioWildcardPrefix: string;
  studioMaxImages: string;
  studioImageTargets: string;
  studioAddImageTarget: string;
  studioAutoBindImages: string;
  studioConsolidateImages: string;
  studioUnusedNode: string;
  studioSlotLabel: string;
  studioUnsavedBadge: string;
  studioRevert: string;
  studioRevertTitle: string;
  studioRevertDesc: string;
  studioRevertConfirm: string;
  studioUnsavedLeaveTitle: string;
  studioUnsavedLeaveDesc: string;
  studioSaveAndContinue: string;
  studioDiscardChanges: string;
  studioKeepEditing: string;
  studioUndo: string;
  studioRedo: string;
  studioRecoveryFound: string;
  studioRecoveryRestore: string;
  studioRecoveryDismiss: string;
  studioParentToggle: string;
  studioAdvancedParam: string;
  studioPrependPrompt: string;
  studioCastType: string;
  studioSplits: string;
  studioAddParam: string;
  studioAddPromptModifier: string;
  studioAddResolutionSplit: string;
  studioAddCustomParam: string;
  studioBypassGroups: string;
  studioAddBypassGroup: string;
  studioCreateBypassToggle: string;
  studioMoreWorkflowMeta: string;
  studioDragToReorder: string;
  studioStandardKeys: string;
  studioValidate: string;
  studioValidationPassed: string;
  studioValidationErrors: string;
  studioValidationWarnings: string;
  studioValidationInfos: string;
  studioAutoFix: string;
  studioAutoFixAll: string;
  studioJumpToCard: string;
  studioSaveAnyway: string;
  studioReviewIssues: string;
  studioSaveValidationTitle: string;
  studioSeedRandomHint: string;
  editorTitle: string;
  editorSources: string;
  editorAddFromOutputs: string;
  editorAddAllFull: string;
  editorEmptyTitle: string;
  editorEmptyHint: string;
  editorGoToOutputs: string;
  editorTrimIn: string;
  editorTrimOut: string;
  editorSetIn: string;
  editorSetOut: string;
  editorResetTrim: string;
  editorPlaySelection: string;
  editorStepBack: string;
  editorStepForward: string;
  editorSelectedDuration: string;
  editorAddCutToTimeline: string;
  editorAddFullToTimeline: string;
  editorUpdateSegment: string;
  editorCancelEditSegment: string;
  editorMuteSegment: string;
  editorTimelineTitle: string;
  editorTimelineEmpty: string;
  editorTimelineTotal: string;
  editorClearTimeline: string;
  editorExportTitle: string;
  editorFilename: string;
  editorSaveToOutputs: string;
  editorSubfolder: string;
  editorDownloadFile: string;
  editorDestinationRequired: string;
  editorModeLabel: string;
  editorModeReencode: string;
  editorModeCopy: string;
  editorFormatLabel: string;
  editorQualityLabel: string;
  editorQualityHigh: string;
  editorQualityBalanced: string;
  editorQualityCompact: string;
  editorResolutionLabel: string;
  editorResolutionAuto: string;
  editorResolutionFirst: string;
  editorFitLabel: string;
  editorFitContain: string;
  editorFitCover: string;
  editorIncludeAudio: string;
  editorExportBtn: string;
  editorRendering: string;
  editorRenderDone: string;
  editorRenderCancelled: string;
  editorOpenInOutputs: string;
  editorExportToFolder: string;
  editorRevealFile: string;
  editorDuplicateSegment: string;
  editorMoveLeft: string;
  editorMoveRight: string;
  editorRemoveSource: string;
  editorNoAudioTrack: string;
  libraryEditVideos: string;
  libraryEditVideo: string;
  libraryEditVideosTooltip: string;
  editorModeTrimClip: string;
  editorModeSequencePreview: string;
  editorPreviewSequenceBtn: string;
  editorSequenceSegmentCounter: string;
  editorSequenceLoop: string;
  editorSequenceRestart: string;
  editorSequencePrev: string;
  editorSequenceNext: string;
  editorDragToReorder: string;
  editorEditSegmentCut: string;
  editorSaveProject: string;
  editorSaveProjectTitle: string;
  editorProjectNamePlaceholder: string;
  editorProjectSaved: string;
  editorOpenProject: string;
  editorExportProjectFile: string;
  editorImportProjectFile: string;
  editorAutosaveBanner: string;
  editorAutosaveRestored: string;
  editorAutosaveSavedAt: string;
  editorProjectsTabDrafts: string;
  editorProjectsTabOutputs: string;
  editorProjectsEmptyDrafts: string;
  editorProjectsEmptyOutputs: string;
  editorProjectsAutosaveLabel: string;
  editorProjectsMissingBadge: string;
  editorProjectsMissingWarning: string;
  editorRestoreFromMeta: string;
  editorDownloadProjectFile: string;
  editorProjectFileSavedHint: string;
  editorConfirmRestoreTitle: string;
  editorConfirmRestoreBody: string;
  editorConfirmReplace: string;
  editorConfirmAppend: string;
  editorProjectDeleteConfirm: string;
  editorImportInvalidFile: string;
  editorUndo: string;
  editorRedo: string;
  editorSegmentEffectsTitle: string;
  editorEffectsBtn: string;
  editorResetEffects: string;
  editorSpeedLabel: string;
  editorDirectionLabel: string;
  editorDirNormal: string;
  editorDirReverse: string;
  editorDirBoomerang: string;
  editorReverseLimitHint: string;
  editorVolumeLabel: string;
  editorFadeInLabel: string;
  editorFadeOutLabel: string;
  editorTransitionLabel: string;
  editorTransNone: string;
  editorTransFade: string;
  editorTransFadeBlack: string;
  editorTransWipeLeft: string;
  editorTransWipeRight: string;
  editorTransSlideLeft: string;
  editorTransDissolve: string;
  editorTransitionDuration: string;
  editorTransitionClamped: string;
  editorApplyTransitionAll: string;
  editorPreviewReverseNotice: string;
  editorPreviewVolBoostNotice: string;
  editorBadgeFade: string;
  editorJumpLastFrame: string;
  editorCaptureFrame: string;
  editorCaptureSaveFrames: string;
  editorCaptureUseWorkflow: string;
  editorCaptureCopy: string;
  editorCaptureDownload: string;
  editorFrameSavedToast: string;
  editorFrameCopiedToast: string;
  editorFrameCopyFailed: string;
  editorSplitAtPlayhead: string;
  editorSplitHint: string;
  editorSplitToast: string;
  editorUseVideoInWorkflow: string;
  editorNoWorkflowInputSlot: string;
  editorWorkflowNoImageSlot: string;
  editorAddImageBtn: string;
  editorPickImageTitle: string;
  editorNoImagesFound: string;
  editorImageDurationLabel: string;
  editorAddImageToTimeline: string;
  editorKenBurnsLabel: string;
  editorKbNone: string;
  editorKbZoomIn: string;
  editorKbZoomOut: string;
  editorKbPanLeft: string;
  editorKbPanRight: string;
  editorTextOverlayLabel: string;
  editorTextPlaceholder: string;
  editorTextTop: string;
  editorTextCenter: string;
  editorTextBottom: string;
  editorTextSize: string;
  editorTextBoxOpacity: string;
  editorTextClear: string;
  editorAudioTrackTitle: string;
  editorAudioPickOutputs: string;
  editorAudioUpload: string;
  editorAudioNoFiles: string;
  editorAudioDuckingLabel: string;
  editorAudioOffsetLabel: string;
  editorAudioLoopLabel: string;
  editorAudioDisabledGifHint: string;
  editorHwAccelLabel: string;
  editorHwAuto: string;
  editorHwCpu: string;
  editorAnimatedNoAudioHint: string;
  editorImageBadge: string;
  ctxUseAudioInEditor: string;
  editorAudioAddedToast: string;

  // Media cards, duration, editor queue & context menu
  librarySortLongest: string;
  librarySortShortest: string;
  cardInEditor: string;
  cardAddToEditor: string;
  cardAlreadyInEditor: string;
  cardEditableProject: string;
  cardHasAudio: string;
  editorAddedToast: string;
  editorOpenNow: string;
  ctxAddToEditor: string;
  ctxOpenInEditor: string;
  ctxCompareWithSelected: string;
  ctxCopyPrompt: string;
  ctxCopyExpandedPrompt: string;
  ctxCopyParams: string;
  ctxCopyPath: string;
  ctxCopyImage: string;
  ctxPathCopied: string;
  ctxImageCopied: string;
  ctxFilterWorkflow: string;
  ctxFilterDay: string;
  ctxCollections: string;
  ctxLoadingMeta: string;
  ctxBatchHeader: string;
  ctxBatchAddToEditor: string;
  ctxBatchOpenInEditor: string;

  // Wildcards Manager & Editor
  wildcardsManager: string;
  wildcardsManageBtn: string;
  wildcardsSaveSelection: string;
  wildcardsSearchPlaceholder: string;
  wildcardsSearchContent: string;
  wildcardsFilterAll: string;
  wildcardsFilterCustom: string;
  wildcardsFilterOverrides: string;
  wildcardsFilterGarage: string;
  wildcardsFilterWorkflow: string;
  wildcardsNew: string;
  wildcardsImport: string;
  wildcardsExport: string;
  wildcardsInsertPrompt: string;
  wildcardsCopyToken: string;
  wildcardsTokenCopied: string;
  wildcardsCustomizeOverride: string;
  wildcardsCloneCustom: string;
  wildcardsRestoreDefault: string;
  wildcardsRename: string;
  wildcardsDelete: string;
  wildcardsModeVisual: string;
  wildcardsModeCode: string;
  wildcardsGarageNotice: string;
  wildcardsOverrideNotice: string;
  wildcardsAddItem: string;
  wildcardsPasteList: string;
  wildcardsPastePlaceholder: string;
  wildcardsPasteApply: string;
  wildcardsDeduplicate: string;
  wildcardsSortAZ: string;
  wildcardsAiGenerate: string;
  wildcardsFilterItems: string;
  wildcardsUnsaved: string;
  wildcardsDiscard: string;
  wildcardsSave: string;
  wildcardsSaved: string;
  wildcardsPlaygroundTitle: string;
  wildcardsPlaygroundTemplate: string;
  wildcardsPlaygroundCount: string;
  wildcardsPlaygroundSeed: string;
  wildcardsPlaygroundReroll: string;
  wildcardsPlaygroundUnresolved: string;
  wildcardsPlaygroundDirtyHint: string;
  wildcardsUsedBy: string;
  wildcardsUsedByNone: string;
  wildcardsNoSelection: string;
  wildcardsCreateTitle: string;
  wildcardsKeyLabel: string;
  wildcardsCreateBtn: string;
  wildcardsConfirmDiscard: string;
  wildcardsConfirmDelete: string;
  wildcardsConfirmRestore: string;
  wildcardsAiTitle: string;
  wildcardsAiPromptPlaceholder: string;
  wildcardsAiCount: string;
  wildcardsAiUseSyntax: string;
  wildcardsAiRun: string;
  wildcardsAiAddSelected: string;
  wildcardsAiNeedLlm: string;
  wildcardsAiOpenSettings: string;
  wildcardsImportTitle: string;
  wildcardsImportChooseFile: string;
  wildcardsImportNamespace: string;
  wildcardsImportConflict: string;
  wildcardsConflictRename: string;
  wildcardsConflictSkip: string;
  wildcardsConflictOverwrite: string;
  wildcardsImportPrefixYaml: string;
  wildcardsImportRun: string;
  wildcardsExportScope: string;
  wildcardsExportAllUser: string;
  wildcardsExportSelectedKey: string;
  wildcardsExportFormat: string;
  wildcardsExportDownload: string;
  wildcardsExpandAll: string;
  wildcardsCollapseAll: string;
  wildcardsFolderToggleHint: string;
}

export const translations: Record<Language, Translations> = {
  en: {
    appName: "IVIai Studio",
    tagline: "ComfyUI workflow hub",
    language: "Language",

    execute: "Execute",
    outputsTitle: "Outputs",
    hideOutputs: "Hide outputs",
    showOutputs: "Show outputs",
    zoomIn: "Zoom in",
    zoomOut: "Zoom out",
    zoomReset: "Reset zoom (100%)",
    settingsTabAbout: "About & License",
    aboutSectionTitle: "License & Attribution",
    aboutDerivedFrom: "Derived from ForgeHub (c) 2025 huchukato",
    aboutLicenseSummary: "Distributed under Business Source License 1.1 (BSL 1.1), transitioning to Apache License 2.0 24 months after each version's first public release.",
    aboutLicenseTab: "LICENSE (BSL 1.1)",
    aboutNoticeTab: "NOTICE",
    aboutCopy: "Copy",
    aboutCopied: "Copied",
    aboutStatusTitle: "View license and legal notices",
    outputsHiddenNotice: "Output media hidden",
    filter_all: "All",
    filter_image: "Images",
    filter_video: "Videos",
    filter_audio: "Audio",
    promptAssist: "Prompt assist",
    workflowDoc: "Guide",
    workflowDocTitle: "Workflow Guide",
    workflowDocPin: "Pin side panel",
    workflowDocUnpin: "Unpin panel",
    workflowDocToc: "Contents",
    workflowDocCopy: "Copy",
    workflowDocCopied: "Copied",
    workflowDocInsertPrompt: "Use in Prompt",
    workflowDocApplyPreset: "Apply Recipe",
    workflowDocPresetApplied: "Applied!",
    workflowDocLoading: "Loading guide...",
    workflowDocEmpty: "No documentation available for this workflow.",
    collapseSidebar: "Hide workflows panel",
    expandSidebar: "Show workflows panel",
    settings: "Settings",
    library: "Library",
    jobsGenerating: "generating",
    jobsQueued: "queued / cold start",
    jobsDownloading: "downloading",
    jobsHistory: "Job history",
    jobsActive: "Active",
    jobsCancelAll: "Cancel all",
    jobsAll: "All",
    jobsSuccess: "Success",
    jobsError: "Failed",
    jobsCancelled: "Cancelled",
    jobsSearch: "Search prompt, model or error…",
    jobsEmpty: "No job submissions recorded yet.",
    importToForm: "Import to form",
    usePromptOnly: "Use prompt only",
    openFullHistory: "Open full job history",
    fileRemoved: "File removed",
    downloadSize: "Download",
    execTime: "Exec",
    queueTime: "Queue",
    batchQueueTime: "Batch queue",
    downloadTime: "DL",
    totalTime: "Total",
    parametersLabel: "Parameters",
    missingInputsNotice: "Imported parameters, but some previous input files are no longer on disk: {0}",
    workflowMissingNotice: "Workflow '{0}' is no longer available in the catalog.",
    resetDefaults: "Reset defaults",
    resetDefaultsTitle: "Reset this workflow's parameters to defaults",
    stop: "Stop",
    loadingWorkflows: "Loading workflows…",
    outputsEmpty: "Generated media\nappears here",

    searchWorkflows: "Search workflows…",
    noWorkflows: "No workflows in this category.",
    favoritesOnly: "Only favorites",
    addFavorite: "Add to favorites",
    removeFavorite: "Remove from favorites",
    noFavoriteWorkflows: "No favorite workflows yet.",
    showAllWorkflows: "Show all workflows",
    workflowsSection: "Workflows",
    favoritesOnlyDefaultLabel: "Show only favorite workflows by default",
    favoritesOnlyDefaultHint: "Sets the initial state of the 'Only favorites' checkbox in the left sidebar when IVIai Studio opens.",
    filterAll: "All",
    filterV2: "V2",
    filterV1: "V1",
    hideMigratedV1: "Hide V1 migrated to V2",
    ephemeralV2Notice: "V1 workflow — will run via ephemeral V2 transpilation on this V2-only worker.",
    categories: { agent: "Agent", video: "Video", image: "Image", audio: "Audio", other: "Other" },

    secPrompt: "Prompt",
    secEnhancer: "Enhancer (QwenVL)",
    secGeneration: "Generation",
    secPost: "Post-processing",
    secAdvanced: "Advanced",
    sizeAutoHint: "Automatically follows the input image aspect ratio",
    postPassthrough: "Passthrough",
    qualityCompact: "Compact (60)",
    qualityStandard: "Standard (75)",
    qualityHigh: "High (90)",
    secParameters: "Parameters",
    enhancerBadge: "prompt goes through QwenVL-Mod",
    enhancerPreviewBtn: "Enhance",
    enhancerPreviewing: "Enhancing…",
    enhancerAutoDisabledNote: "Worker QwenVL was turned off automatically after manual Enhance to avoid double-enhancing — re-enable if desired.",
    enhancerCancel: "Cancel",
    enhancerRunningStatus: "Enhancing prompt… ({0}s)",
    enhancerReadyTitle: "Enhancement ready",
    enhancerConflictWarning: "You edited the prompt while enhancement was running.",
    enhancerOriginalLabel: "Original sent",
    enhancerSuggestedLabel: "Suggested (editable)",
    enhancerApplyBtn: "Apply",
    enhancerAppendBtn: "Append",
    enhancerRetryBtn: "Retry",
    enhancerDiscardBtn: "Discard",
    enhancerRestoreOriginalBtn: "Restore original",
    enhancerViewOriginalBtn: "View original",
    enhancerHideOriginalBtn: "Hide original",
    enhancerRestoredOriginalLabel: "Original before enhance",
    enhancerPendingBannerRunning: "Prompt enhancement running ({0}s)…",
    enhancerPendingBannerReady: "Prompt enhancement ready for review",
    enhancerExecuteRunningConfirm: "A prompt enhancement is still running. Execute the job with the current prompt anyway?",
    enhancerExecuteReadyConfirm: "A prompt enhancement suggestion is ready for review and has not been applied yet. Execute with the current prompt anyway?",
    translatorAutoBackTranslate: "Auto-translate back",
    translatorAutoBackTranslateTitle: "Automatically translate the enhanced English prompt back to your native language for verification",
    seedModeAuto: "Auto",
    seedModeFixed: "Fixed",
    seedModeAutoTitle: "Auto-randomize after each run (and per batch item)",
    seedModeFixedTitle: "Fixed seed (stays the same across runs)",
    seedRollNowTitle: "Roll a new random seed now",
    seedUseImportedOriginal: "Use original job seed ({0})",
    seedAutoTag: "auto",
    enhancerSendImages: "Send reference images to LLM (Vision)",
    enhancerSendImagesHint: "Attach input images when enhancing I2V/Edit prompts; falls back to text-only if the model doesn't support vision.",
    storyboardVisualBtn: "Storyboard",
    storyboardRawTextBtn: "Raw Text",
    storyboardTitle: "Storyboard",
    storyboardTitleLtx: "LTX Storyboard",
    storyboardSceneSingular: "scene",
    storyboardScenePlural: "scenes",
    storyboardEach: "each",
    storyboardAuto: "auto",
    storyboardAddScene: "Add scene",
    storyboardSceneBadge: "Scene",
    storyboardScenePlaceholder: "Describe scene #{0}...",
    storyboardDurationTitle: "Scene duration in seconds (blank = even split)",
    storyboardMoveUp: "Move up",
    storyboardMoveDown: "Move down",
    storyboardRemoveScene: "Remove scene",
    storyboardReplaceKeyframe: "Replace keyframe from disk",
    storyboardUploadKeyframe: "Upload keyframe from disk",
    storyboardPickKeyframe: "Pick image or video frame from Outputs",
    storyboardClearKeyframe: "Clear keyframe",
    storyboardEnhanceAllBtn: "Enhance storyboard",
    storyboardEnhanceSceneBtn: "Enhance scene",
    storyboardEnhanceAllRunning: "Enhancing full storyboard… ({0}s)",
    storyboardAllReadyTitle: "Storyboard enhancement ready",
    storyboardAllApplyBtn: "Apply all",
    storyboardRestoreAllBtn: "Restore original storyboard",
    translatorBtn: "Translate",
    translatorTitle: "Prompt Translator",
    balancesRefreshTitle: "Refresh balances",
    balanceRunpodTooltip: "RunPod balance ({0}) — click to refresh",
    balanceComfyPortalTooltip: "Comfy.org credits unavailable via API — open platform.comfy.org",
    balanceComfyCreditsTooltip: "Comfy.org credits — click to refresh",
    balanceGTranslateTooltip: "Google Cloud Translate monthly free tier (local count): {0} / 500,000 chars used",
    balanceGTranslateOverTooltip: "Google Cloud Translate monthly estimate (local count): {0} chars (~${1})",
    balanceUnavailable: "Unavailable",
    translatorSectionTitle: "Prompt Translator",
    translatorNativeLang: "Native language",
    translatorNativeAuto: "Auto (OS: {0})",
    translatorProvider: "Translation engine",
    translatorProviderGoogleFree: "Google Translate (Free)",
    translatorProviderGoogleCloud: "Google Cloud Translation API",
    translatorProviderGemini: "Google Gemini (AI Studio)",
    translatorProviderLlm: "IVIai Studio LLM",
    translatorGoogleCloudKey: "Google Cloud API Key",
    translatorGoogleCloudMonthlyChars: "Monthly usage: {0} / 500,000 chars",
    translatorGeminiKey: "Gemini API Key",
    translatorGeminiModel: "Gemini Model",
    translatorGeminiModelsRefresh: "Fetch models",
    translatorGeminiModelCustom: "Custom / manual...",
    translatorGeminiModelsLoading: "Loading models...",
    translatorLlmStatusOk: "LLM configured",
    translatorLlmStatusMissing: "LLM not configured",
    translatorOpenLlmSettings: "Configure LLM",
    translatorTestBtn: "Test translation",
    translatorTesting: "Testing…",
    translatorTestOk: "OK: {0}",
    translatorAutoTranslate: "Auto-translate",
    translatorTranslateNow: "Translate now",
    translatorApplyBtn: "Apply to Prompt",
    translatorRevertBtn: "Revert",
    translatorTranslating: "Translating…",
    translatorSynced: "Synced",
    translatorPaused: "Paused",
    translatorDivergenceBanner: "The English prompt was modified outside the translator.",
    translatorDivergenceUpdateNative: "Update native text",
    translatorDivergenceKeepNative: "Keep previous native",
    translatorFallbackGoogleFree: "Use Google Translate (Free) now",
    translatorVisualContext: "Use selected image as visual context",
    translatorDirNativeToEn: "Translate {0} → English",
    translatorDirEnToNative: "Translate English → {0}",
    translatorSaveDefault: "Save as default",
    translatorSavedDefault: "Saved",
    translatorPlaygroundTitle: "Translation Playground",
    translatorPlaygroundClear: "Clear",
    translatorPlaygroundInsert: "Insert into main",
    translatorPlaygroundCollapse: "Collapse playground",
    translatorPlaygroundExpand: "Expand playground",
    translatorMediaPanelTitle: "Job Input Media",
    translatorMediaEmpty: "Drop images/videos here or import from Outputs",
    translatorFromOutputs: "From Outputs",
    translatorUploadMedia: "Upload",
    translatorDescribeImage: "Describe (QwenVL)",
    translatorDescribingImage: "Describing…",
    translatorDescribeImageTooltip: "Extract English description from the selected image via Qwen3.8-27B-Heretic and append to the English prompt",
    translatorInsertRef: "Insert ref",
    translatorNativePromptLabel: "Native prompt ({0})",
    translatorFloatMode: "Floating panel",
    translatorModalMode: "Modal view",
    history: "History",
    historyLoading: "Loading…",
    historyEmpty: "No prompts embedded in outputs yet",
    noPrompt: "(no prompt)",
    promptTrace: "Prompt trace",
    traceFills: "fills after generation",
    traceBody: "Wildcard-expanded and QwenVL prompts appear here.",
    uploadVideo: "Upload video",
    changeVideo: "Change",
    uploadAudio: "Upload audio",
    changeAudio: "Change",
    noParams: "No parameters declared in this workflow's .meta.json.",

    selectMultiple: "Select multiple",
    exitSelection: "Exit selection",
    selectAll: "Select all",
    deselectAll: "Deselect all",
    downloadZip: "Download ZIP",
    download: "Download",
    cancel: "Cancel",
    delete: "Delete",
    deleting: "Deleting…",
    useAsInput: "Use as input image",
    outputsEmptyLib: "Generated outputs will appear here.",
    previous: "Previous (←)",
    next: "Next (→)",
    capturing: "Capturing…",
    setCurrentFrame: "Set current frame",
    setLastFrame: "Set last frame as reference",
    useAsRef: "Use as reference",
    uploadFromDisk: "Disk",
    pickFromOutputs: "Outputs",
    pickFromOutputsTitle: "Pick image or video frame from Outputs",
    pickMediaFromOutputsTitle: "Pick from Outputs",
    pickerBannerTitle: "Selecting for: {0}",
    pickerBannerImageHint: "Click an image to select, or open a video to capture a frame",
    pickerBannerMediaHint: "Click an item to select it for this field",
    pickerCancel: "Cancel selection",
    pickerCaptureFrameBadge: "Capture frame",
    pickerContinueTitle: "Continue selecting images?",
    pickerContinueBody: "Added to {0} ({1}/{2}). {3} slot(s) still available. Do you want to keep selecting from Outputs or finish and return?",
    pickerContinueAction: "Continue selecting",
    pickerFinishAction: "Finish and return",
    useAsInputChooseTarget: "Send to input slot",
    useAsInputAddedToast: "Added to {0}",
    openViewer: "Open viewer",
    generationDetails: "Generation details",
    toggleDetails: "Toggle details (I)",
    copy: "Copy",
    copied: "Copied",
    promptApplied: "Prompt applied",
    noJobMetadata: "No generation history found for this file.",
    embeddedMetaBadge: "File metadata",
    inputsUsed: "Inputs used",
    jobOutputs: "Outputs from this job",
    openInHistory: "Open in history",
    removeFromHistory: "Remove from history",
    removeFromHistoryConfirm: "Remove this job record from history? The media file on disk will be kept.",
    promptLabel: "Prompt",
    expandedPromptLabel: "Expanded prompt",
    fileSizeLabel: "File size",
    createdAtLabel: "Created",
    galleryModeLabel: "Outputs gallery",
    galleryModeContinuous: "Continuous list",
    galleryModePaged: "Paged",
    galleryPageSize: "Items per page",
    loadMore: "Load more ({0} remaining)",
    loadingMore: "Loading…",
    pageOf: "Page {0} / {1}",
    prevPage: "Prev",
    nextPage: "Next",
    repeatCountTitle: "Number of repetitions (1–500)",
    batchLabel: "Batch",
    batchStopRemaining: "Stop pending",
    batchStopRemainingTitle: "Stop queuing remaining runs (running jobs will finish unless cancelled individually)",
    batchSettingsLabel: "Batch execution",
    batchConcurrencyLabel: "Max concurrent jobs",
    batchConfirmLabel: "Confirm batch from",
    batchConfirmHint: "0 = never ask",
    batchConfirmPrompt: "Queue {0} runs of \"{1}\"? (Pending runs can be stopped at any time.)",

    runpodServerless: "RunPod (Serverless / Pod)",
    apiKey: "API Key",
    apiKeySet: "(set — empty = keep)",
    getApiKey: "Get your API key →",
    endpointId: "Endpoint ID or Pod URL",
    detect: "Detect from account",
    detecting: "Detecting…",
    noEndpoints: "No endpoints found on this account",
    pickEndpoint: "— pick an endpoint —",
    switchEndpoint: "Switch RunPod endpoint",
    refreshEndpoints: "Refresh",
    openRunpodSettings: "RunPod settings",
    endpointNotInList: "Current endpoint not found in active list",
    endpointNotSet: "not set",
    chatLlm: "Chat (LLM)",
    service: "Service",
    openaiCompat: "OpenAI-compatible endpoint",
    selectModel: "— select a model —",
    customModel: "Custom (type manually)",
    saveKeyHint: "Save the API key below to list models.",
    runpodKeyHint: "Uses the RunPod API key above — billing is per-token on your RunPod account.",
    s3Section: "Output storage (S3)",
    s3ModeLabel: "S3 offload mode",
    s3ModeAuto: "Auto (Attached endpoint volume)",
    s3ModeRunpodVolume: "RunPod dedicated S3 volume",
    s3ModeCloudflareR2: "Cloudflare R2 / Custom S3",
    s3ModeOff: "Disabled",
    s3EndpointUrl: "Endpoint URL",
    s3BucketName: "Bucket name",
    s3Region: "Region",
    s3CleanupAfterDownload: "Delete remote file after download",
    s3TestConnection: "Test S3 connection",
    s3Testing: "Testing…",
    s3TestOk: "S3 connection OK",
    s3DedicatedVolumePick: "Select S3-capable RunPod volume…",
    s3RefreshVolumes: "Refresh",
    s3NoS3Volumes: "No S3-capable RunPod volumes found",
    s3OffHint: "Serverless outputs >10 MB require S3 offload (Pods do not).",
    s3Hint: "Needed to download large video outputs — they're offloaded to the endpoint's network volume. Create the credentials in the RunPod console.",
    s3AccessId: "S3 Access ID",
    s3AccessSecret: "S3 Access Secret",
    s3Volume: "Network volume ID",
    s3Datacenter: "Datacenter",
    s3Detect: "Detect from endpoint",
    s3Detecting: "Detecting…",
    s3AutoFilled: "Auto-filled from {0}",
    s3NoVolume: "No network volume attached to this endpoint",
    s3EndpointNotFound: "Endpoint not found in this RunPod account",
    save: "Save",
    saving: "Saving…",
    close: "Close",
    settingsGroupLocal: "IVIai Studio (Local)",
    settingsGroupRemote: "Remote & Integrations",
    settingsTabLocal: "Visual & Interface",
    settingsTabStorage: "Storage & Data",
    settingsTabRunpod: "RunPod & S3",
    settingsTabComfyCloud: "Comfy Cloud",
    comfyCloudTitle: "Comfy Cloud (cloud.comfy.org)",
    comfyCloudBaseUrl: "Base URL",
    comfyCloudBaseUrlHint: "Default: https://cloud.comfy.org (or a Comfy API Deployment URL).",
    comfyCloudSendPartnerKey: "Send API key to Partner Nodes (api_key_comfy_org)",
    comfyCloudSendPartnerKeyHint: "Required by paid Partner Nodes (Gemini, OpenAI, Seedream, etc.) on cloud.comfy.org. Consumes credits on your Comfy.org account.",
    comfyCloudCustomHostKeyWarning: "Warning: the configured URL is not https://cloud.comfy.org. Your Comfy Cloud API key will be sent inside extra_data to this custom host.",
    studioPartnerKeyLabel: "Partner Nodes Key (api_key_comfy_org)",
    studioPartnerKeyInherit: "Inherit from Settings",
    studioPartnerKeyEnabled: "Always send",
    studioPartnerKeyDisabled: "Never send",
    comfyCloudRemoteCleanup: "Remote media cleanup after download",
    comfyCloudRemoteCleanupHint: "Automatically delete remote assets on Comfy Cloud after local download succeeds.",
    remoteCleanupOff: "Off (keep remote media)",
    remoteCleanupOutputs: "Delete remote outputs only",
    remoteCleanupAll: "Delete remote outputs and uploaded inputs",
    studioRemoteCleanupLabel: "Remote media cleanup",
    studioRemoteCleanupInherit: "Inherit from Settings",
    studioRemoteCleanupHint: "Deletes remote Comfy.org assets only after local download succeeds.",
    comfyCloudTestConn: "Test connection",
    comfyCloudTesting: "Testing…",
    comfyCloudConnected: "Connected",
    comfyCloudGetKey: "Manage Comfy Cloud API keys",
    settingsTabLlm: "Prompt Assist (LLM)",
    settingsUnsavedChanges: "Unsaved remote/backend changes",
    settingsLocalAutoSaved: "Local preferences apply automatically",
    settingsStatusConfigured: "Configured",
    settingsStatusKeyMissing: "API key required",
    batchConfirmSection: "Batch safety confirmation",
    appUpdatesSection: "Application",
    runpodConcurrencySection: "Job concurrency & RunPod workers",
    runpodHealthReady: "Ready",
    runpodHealthInit: "Cold start",
    runpodHealthThrottled: "Throttled",
    runpodHealthOffline: "Offline",
    runpodHealthOnline: "Online",
    runpodPodStart: "Start",
    runpodPodStop: "Stop",
    runpodPodRestart: "Restart",
    runpodPodAutoStop: "Auto-stop",
    runpodPodClearAutoStop: "Clear",
    runpodOpenComfyUi: "ComfyUI",
    runpodPodStoppedHint: "Start the Pod before selecting it.",
    runpodWorkersMinLabel: "Min workers",
    runpodWorkersMaxLabel: "Max workers",
    runpodIdleTimeoutLabel: "Idle timeout (s)",
    runpodExecTimeoutLabel: "Exec timeout (s)",
    runpodScalerTypeLabel: "Scaler type",
    runpodScalerValueLabel: "Scaler value",
    runpodApplyConfig: "Apply config",
    runpodApplyingConfig: "Applying...",
    runpodApplyConfigDone: "Serverless config updated.",
    runpodPurgeQueue: "Purge queue",
    runpodPurgeQueueConfirm: "Purge {0} queued job(s)?",
    runpodPurgeQueueDone: "Purged {0} queued job(s).",
    runpodPresetEconomy: "Economy",
    runpodPresetInteractive: "Interactive",
    runpodPresetBatch: "Batch Turbo",
    runpodPodControlTitle: "Pod control",
    livePreviewTitle: "Live Preview",
    livePreviewDownload: "Download preliminary",
    livePreviewAbort: "Abort generation",
    livePreviewEmpty: "Waiting for first preview frame...",
    modeRunpod: "RunPod Control Center",
    runpodCenterCompute: "Pod/Serverless",
    runpodCenterLogs: "Logs",
    runpodCenterVolumes: "Storage",
    runpodFreeVram: "Free VRAM",
    runpodTerminatePod: "Terminate",
    livePreviewToggleLabel: "Live Preview",
    livePreviewComfyCloudHint: "Live Preview — On Comfy.org, depends on remote API frames or intermediate outputs (no step-by-step video preview)",
    livePreviewStudioTitle: "Live Preview",
    livePreviewStudioMode: "Mode",
    livePreviewStudioSampler: "Target sampler",
    livePreviewStudioTaehv: "TAEH model",
    livePreviewStudioDefaultOn: "Enabled by default",
    stageQueued: "Queued",
    stageMedia: "Media",
    stageExecuting: "Executing",
    stageDownload: "Download",
    runpodNewCompute: "+ New Pod / Serverless",
    runpodModalCreatePod: "Create RunPod Pod",
    runpodModalCreateServerless: "Create Serverless Endpoint",
    runpodModalCreatePopulate: "Populate Storage (Auto-Terminate CPU Pod)",
    runpodPresetPodGpu: "Pod GPU",
    runpodPresetPodCpu: "Pod CPU Maint.",
    runpodPresetPopulate: "Populate Storage",
    runpodPresetServerless: "Serverless Prod",
    runpodPresetsLabel: "Presets:",
    runpodNameLabel: "Name",
    runpodDockerImageLabel: "Docker Image (Docker Hub)",
    runpodDockerCustomToggle: "Custom",
    runpodDockerListToggle: "Use Docker Hub list",
    runpodDockerLoading: "Loading tags...",
    runpodVolumeSection: "Network Volume (Storage)",
    runpodNewVolumeBtn: "New Volume",
    runpodNoVolumeOption: "No Network Volume (ephemeral storage)",
    runpodVolumeNamePlaceholder: "Volume name",
    runpodVolumeMinGbError: "Minimum RunPod volume size is 10 GB.",
    runpodDatacenterLabel: "Data Center",
    runpodDatacenterGpuAvail: "GPU availability in {0}",
    runpodDatacenterCpuAvail: "CPU availability in {0}",
    runpodNoCpuTag: "No CPU",
    runpodDcNoCpuWarning: "No CPU instances are currently available in {0}. Initial model population will require a fallback GPU pod (auto-terminated on completion).",
    runpodDcNoCpuCheapestGpu: "Cheapest available GPU: {0} (${1}/h · ~${2} / ~{3} min)",
    runpodPopulateGpuFallbackWarn: "No CPU available in {0} — using GPU fallback (${1}/h · ~${2} / ~{3} min). Auto-terminate is enabled to avoid idle charges.",
    runpodPopulateGpuCostWarn: "GPU mode selected (${0}/h · ~${1} / ~{2} min). CPU is cheaper when available; keep auto-terminate enabled.",
    runpodPopulateNoGpuAvail: "No GPU available in this datacenter to populate the volume.",
    runpodFinBalanceLabel: "Balance",
    runpodFinBurnLabel: "Current cost",
    runpodFinRunwayLabel: "Est. runway",
    runpodFinRunwayWarn: "Low balance: ends in {0}",
    runpodFinRunwayCrit: "Critical balance: ends in {0}",
    runpodFinStorageOnly: "storage only: {0}",
    runpodFinTopUpBtn: "Add credits",
    runpodFinDaysShort: "d",
    runpodFinOverYear: "> 1y",
    runpodServerlessVolumeRequired: "Serverless endpoints require a pre-populated Network Volume or Global Volume so workers do not re-download models on every cold start.",
    runpodCreateVolumeNowBtn: "Create Volume now",
    runpodEphemeralBadge: "Ephemeral",
    runpodEphemeralPodWarn: "Ephemeral Pod: models (~{0} GB) will be downloaded on first boot using this GPU (~{1} min · ~${2}) with VOLUME_READ_ONLY=false and deleted when the Pod is terminated.",
    runpodEphemeralProfileRequired: "Select at least one MODEL_PROFILES entry for an ephemeral Pod.",
    runpodPodAddModelsBtn: "Models",
    runpodPodDownloadModelsBtn: "Download on Pod",
    podPreparingBanner: "Selected Pod is still preparing ({0}) — workflow submission is temporarily unavailable until it is ready.",
    podUnavailableTooltip: "Pod unavailable: waiting for boot / model loading to complete",
    openRunpodControlCenterBtn: "Open Control Center",
    settingsNavRunpodControl: "RunPod Control Center",
    noRunpodEndpointBanner: "No RunPod Pod or Serverless endpoint configured — create or select one in RunPod Control Center to submit workflows.",
    noRunpodEndpointTooltip: "Configure or select a RunPod Pod/Serverless endpoint to execute workflows",
    podOfflineBanner: "The selected Pod is offline or terminated — select or create another Pod/Serverless in RunPod Control Center.",
    podFailedBanner: "ComfyUI failed to start on the selected Pod — check Logs or restart the Pod in RunPod Control Center.",
    runpodHighPerfBadge: "High-Perf",
    runpodVolumeEstMonthly: "~${0}/mo (${1}/GB)",
    runpodVolumeTypeRegional: "Network Volume (Regional)",
    runpodVolumeTypeGlobal: "Global Volume",
    runpodGlobalVolumesTitle: "Global Volumes",
    runpodGlobalVolumeHint: "Accessible across regions, scales automatically without a fixed GB cap.",
    runpodGlobalVolumeNamePlaceholder: "Global volume name",
    runpodGlobalVolumeEmpty: "No global volumes found.",
    runpodVolumeExtendBtn: "Extend / Rename",
    runpodVolumeRenameBtn: "Rename",
    runpodVolumeDeleteBtn: "Delete",
    runpodVolumeInUseBadge: "In use ({0})",
    runpodVolumeExtendIrreversible: "Warning: volume size can only increase and cannot be reduced later.",
    runpodVolumeExtendPrompt: "New size must be >= current size ({0} GB) and <= 4096 GB.",
    runpodVolumeDeleteConfirm: "Type \"{0}\" to permanently delete this volume and all its data:",
    runpodVolumeInUseWarning: "This volume is attached to: {0}. Detach or terminate them first.",
    runpodVolumeSaveBtn: "Save",
    runpodDeleteServerlessConfirm: "Type \"{0}\" to permanently delete this Serverless endpoint:",
    runpodHardwareLabel: "Hardware",
    runpodAvailInRegion: "Availability in {0}",
    runpodAvailGlobal: "Global availability",
    runpodLoadingHardware: "Querying region availability...",
    runpodUnavailable: "Unavailable",
    runpodOutOfCapacity: "Out of capacity",
    runpodGenLatest: "Latest generation",
    runpodGenPrevious: "Previous generation",
    runpodGenAll: "All",
    runpodWorkerPriority: "Worker priority",
    runpodPriorityAvailability: "Availability",
    runpodPriorityLeastVram: "Least VRAM",
    runpodPriorityMostVram: "Most VRAM",
    runpodPriorityLowestCost: "Lowest cost",
    runpodReadOnlyLabel: "VOLUME_READ_ONLY=true (recommended for GPU; uncheck for maintenance)",
    runpodAutoPopulateLabel: "Auto-download selected models on boot (VOLUME_AUTOPOPULATE=true)",
    runpodAutoTerminateLabel: "Automatically terminate CPU Pod once download completes",
    runpodShowPorts: "Ports",
    runpodHidePorts: "Hide ports",
    runpodExposedPorts: "Exposed ports",
    runpodEnableFlashboot: "Enable FlashBoot",
    runpodProfilesSection: "MODEL_PROFILES",
    runpodProfilesServerlessHint: "Reference profiles expected on the volume (Serverless does not auto-download on cold start).",
    runpodProfilesPodHint: "To populate an empty volume cheaply (~$0.06/h), use the Populate Storage preset.",
    runpodProfilesPopulateHint: "Spawns a low-cost CPU Pod, downloads missing models for these profiles, and auto-terminates when finished.",
    runpodEstimatedLabel: "Estimated:",
    runpodExceedsVolume: "(exceeds volume!)",
    runpodCreateAction: "Create",
    runpodCreatingAction: "Creating...",
    runpodStartPopulateAction: "Start Populate & Monitor",
    runpodPopulateVolumeBtn: "Populate (CPU)",
    runpodPopulateMonitorTitle: "Storage Populate Monitor",
    runpodPopulateCancelBtn: "Cancel & Terminate",
    runpodImageRequiredError: "Please select or enter a Docker image.",
    runpodVolumeRequiredPopulateError: "Select a Network Volume to populate.",
    runpodMaintOptionsTitle: "Maintenance options (update-models.sh)",
    runpodLogsTargetLabel: "Target",
    runpodLogsWorkerLabel: "Worker",
    runpodLogsNoWorkers: "No active workers right now — logs appear while a worker is running.",
    runpodLogsNoTarget: "Select a Pod or Serverless endpoint to inspect logs.",
    runpodLogsFilterPlaceholder: "Filter logs...",
    runpodLogsAutoScroll: "Auto-scroll",
    runpodLogsRefresh: "Refresh",
    runpodLogsClear: "Clear",
    runpodLogsCopy: "Copy",
    runpodLogsDownload: "Download",
    runpodLogsStopStream: "Stop stream",
    runpodLogsEmpty: "No logs loaded.",
    runpodLogsOpenBtn: "Logs",
    runpodNewPod: "+ New Pod",
    runpodNewServerless: "+ New Serverless",
    runpodCpuMaintPod: "Create CPU Maintenance Pod",
    runpodLiveStream: "Live stream",
    runpodUpdateModels: "Update models",
    runpodModeServerless: "Serverless",
    runpodModePod: "Pod (sequential queue)",
    runpodRemoteWorkersLabel: "Remote max workers",
    runpodRemoteWorkersBadge: "Max {0} worker(s)",
    runpodCheckEndpoint: "Refresh from RunPod",
    runpodMatchRemote: "Match RunPod ({0})",
    runpodSetToOne: "Set to 1",
    runpodPodConcurrencyHint: "Pods run ComfyUI sequentially (1 job at a time). Keeping local concurrency at 1 avoids long remote queue waits.",
    runpodAboveRemoteHint: "Local concurrency ({0}) exceeds the endpoint's current max workers ({1}). Extra jobs will wait in RunPod's queue unless you raise max workers below.",
    runpodHighConcurrencyHint: "High concurrency can spin up multiple GPU workers simultaneously and multiply cold-start/usage costs.",
    runpodRemoteScaleTitle: "Update Serverless max workers on RunPod",
    runpodRemoteScaleHint: "Directly updates workers.max on your RunPod Serverless endpoint (1–50). Affects all clients using this endpoint.",
    runpodSyncLocalCheckbox: "Also set IVIai Studio local max concurrent jobs to this value",
    runpodApplyRemoteWorkers: "Apply to RunPod",
    runpodApplyingRemoteWorkers: "Updating…",
    runpodApplyRemoteConfirm: "Update RunPod Serverless endpoint '{0}' to allow up to {1} concurrent worker(s)? This changes your remote RunPod configuration and may increase GPU billing during batches.",
    runpodApplyRemoteDone: "RunPod Serverless endpoint updated to max {0} worker(s).",
    dataDirSection: "Data storage folder",
    dataDirActive: "Active folder",
    dataDirInputLabel: "Folder path",
    dataDirPlaceholder: "Leave empty or click Browse to select a folder",
    dataDirBrowse: "Browse…",
    dataDirApply: "Apply",
    dataDirApplying: "Applying…",
    dataDirResetDefault: "Reset to default",
    dataDirCopySettings: "Copy current settings if target folder has none",
    dataDirCopySettingsHint: "Existing settings.json in the target folder is never overwritten.",
    dataDirChangedNotice: "Data folder updated immediately.",
    dataDirSourceDefault: "Default",
    dataDirSourceCustom: "Custom",
    dataDirSourceCli: "CLI --data-dir",
    dataDirSourceEnv: "Environment",
    dataDirSourceFallback: "Fallback",
    dataDirCliHint: "This session started with --data-dir. Applying a new folder here updates the active session immediately and saves it as the configured default.",
    dataDirFallbackBanner: "Configured data folder '{0}' is unavailable — using fallback '{1}'.",
    dataDirFallbackReason: "Reason: {0}",
    dataDirOpenSettings: "Open settings",
    storageCleanupButton: "Clear generated data…",
    storageCleanupTitle: "Clear generated data and reset history",
    storageCleanupWarning: "Irreversible action: all generated media, uploaded inputs, thumbnails, prompt/job history, and saved form drafts in this folder will be permanently deleted and cannot be recovered.",
    storageCleanupBaseDir: "Base folder to be cleaned",
    storageCleanupLoading: "Calculating files and size…",
    storageCleanupOutputs: "Outputs (images, videos, audio)",
    storageCleanupUploads: "Uploaded input media",
    storageCleanupThumbs: "Thumbnails cache",
    storageCleanupDatabase: "Generation & prompt database (jobs.db)",
    storageCleanupDatabaseDetail: "{0} jobs, {1} batches",
    storageCleanupSettings: "Saved settings (settings.json — API tokens, S3, LLM)",
    storageCleanupTotal: "Total to delete permanently",
    storageCleanupPreservedHint: "Synced workflows and wildcards are preserved. Browser form drafts (localStorage) will also be cleared.",
    storageCleanupKeepSettings: "Keep API Token, S3, LLM and other settings",
    storageCleanupKeepSettingsHint: "Uncheck to also clear credentials and settings in settings.json.",
    storageCleanupActiveBlocked: "Cannot clean while jobs or batches are active. Wait for completion or cancel them first.",
    storageCleanupConfirmLabel: "Type YES (uppercase) to confirm permanent deletion:",
    storageCleanupConfirmPlaceholder: "YES",
    storageCleanupConfirmButton: "Delete permanently",
    storageCleanupRunning: "Deleting…",
    storageCleanupDone: "Cleaned {0} file(s) ({1}) and reset the generation database.",
    storageCleanupSkipped: "{0} file(s) could not be removed (possibly in use).",
    storageCleanupFilesCount: "{0} files",
    updateAvailable: "IVIai Studio v{0} is available",
    updateIgnoreVersion: "Ignore this version",
    updateIgnoredNotice: "Version v{0} ignored. You can resume updates anytime in Settings → App.",
    updateDismissedNotice: "Reminder dismissed for this session. You can also update anytime in Settings → App.",
    updateWhatsNew: "What's new",
    updateInstallNow: "Update now",
    updateManualDownload: "Manual download",
    updateDownloading: "Downloading update...",
    updateVerifying: "Verifying SHA-256...",
    updateRestarting: "Restarting IVIai Studio...",
    updateActiveJobsWarning: "Active jobs or renders are running. Updating now will interrupt local processing and restart the app.",
    updateAutoCheckLabel: "Check for updates automatically on startup",
    updateAutoCheckDesc: "Checks once when opening IVIai Studio and shows a discreet banner if a newer version is available.",
    updateLater: "Later",
    updateNoNotes: "No release notes provided for this version.",
    updateDownload: "Download",
    updateDetails: "Changelog",
    updateCheck: "Check for updates",
    updateUpToDate: "v{0} — up to date",
    updateNoReleases: "v{0} — no published releases",
    updateFailed: "Update check failed",

    promptPlaceholder: "Prompt — type __ for wildcards (e.g. __pmp/act*__)",
    browseOptions: "Browse options",
    typePlaceholder: "Type…",
    send: "Send",

    backendUrl: "Backend URL",
    backendUrlHint: "Leave empty = same origin (backend-served GUI)",
    chatModel: "Chat model",
    backendGguf: "GGUF (local)",
    backendHf: "HF Transformers",
    model: "Model",
    maxTokens: "Max tokens",
    temperature: "Temperature",
    enableThinking: "Enable thinking",
    noWorkflowSelected: "No workflow selected",
    welcomeTitle: "Hello, I'm IVIai Studio",
    welcomeBody: "Select a workflow and tell me what to do. I can tweak parameters and run it on ComfyUI.",
    userInitial: "U",
    assistantInitial: "Q",
    thinking: "Thinking",
    placeholder: "e.g. set steps to 25 and queue the workflow...",
    addImage: "Add image",
    output: "Output",
    thinkingStatus: "Qwen is thinking…",
    errorPrefix: "Error: {0}",

    modeWorkflows: "Workflows",
    modeOutputs: "Outputs",
    expandToLibrary: "Expand to Library",
    collapseToCompact: "Compact panel",
    chatEmptyHint: "Ask for help writing your prompt — the reply can be pasted into the form's Prompt field.",
    chatUseAsPrompt: "Use as prompt",
    expandHistory: "Expand History",
    selectJobHint: "Select a job from the list to inspect its preview and generation parameters.",
    copyPrompt: "Copy prompt",
    copyError: "Copy error",
    librarySearchPlaceholder: "Search prompts, metadata, parameters, workflows… (/)",
    libraryFavorites: "Favorites",
    libraryAllMedia: "All Media",
    libraryWorkflowsFilter: "Workflows",
    libraryUnlinkedOutputs: "External / Other",
    librarySubfoldersFilter: "Folders",
    libraryRootFolder: "Root",
    libraryDateFilter: "Period",
    libraryDateAll: "All",
    libraryDateToday: "Today",
    libraryDate7d: "7d",
    libraryDate30d: "30d",
    librarySortNewest: "Newest first",
    librarySortOldest: "Oldest first",
    librarySortLargest: "Largest size",
    librarySortName: "Name A–Z",
    librarySortFavorites: "Favorites first",
    libraryReindex: "Sync folder",
    libraryReindexing: "Syncing…",
    libraryReindexDone: "Synced ({0} files, +{1} new)",
    libraryClearFilters: "Clear filters",
    libraryNoResults: "No outputs match the current search or filters.",
    libraryStorageUsage: "{0} files · {1}",
    librarySelectHint: "Select an image, video, or audio item to inspect its prompt and generation metadata.",
    libraryInspectorToggle: "Toggle inspector",
    libraryFavoriteAdd: "Add to favorites (F)",
    libraryFavoriteRemove: "Remove from favorites (F)",
    libraryBatchFavorite: "Favorite",
    libraryBatchUnfavorite: "Unfavorite",
    libraryDeleteFavoritesConfirm: "Warning: {0} selected item(s) are marked as Favorites. Delete permanently?",
    libraryOpenFullscreen: "Open fullscreen",

    libraryCollections: "Collections",
    libraryNewCollection: "New collection",
    libraryCollectionNamePlaceholder: "Collection name…",
    libraryRenameCollection: "Rename collection",
    libraryDeleteCollectionConfirm: "Delete collection '{0}'? Media files on disk will not be deleted.",
    libraryNoCollections: "No collections yet",
    libraryAddToCollection: "Add to collection",
    libraryRemoveFromCollection: "Remove from collection",
    libraryTags: "Tags",
    libraryAddTag: "Add tag",
    libraryAddTagPlaceholder: "+ Add tag…",
    libraryBatchAddTag: "Tag",
    libraryNotes: "Notes",
    libraryNotesPlaceholder: "Add personal notes (searchable)…",
    libraryNotesSaved: "Saved",
    libraryLayoutGrid: "Uniform grid",
    libraryLayoutMasonry: "Masonry layout",
    libraryDensitySmall: "Compact",
    libraryDensityMedium: "Medium",
    libraryDensityLarge: "Large",
    libraryGroupByDate: "Group by date",
    libraryHoverPreview: "Hover video preview",
    libraryDateGroupToday: "Today",
    libraryDateGroupYesterday: "Yesterday",
    libraryDateGroupThisWeek: "This week",
    libraryDateGroupThisMonth: "Earlier this month",
    lightboxZoomIn: "Zoom in (+)",
    lightboxZoomOut: "Zoom out (-)",
    lightboxZoomReset: "Reset zoom (0)",
    lightboxPrevFrame: "Previous frame (,)",
    lightboxNextFrame: "Next frame (.)",
    lightboxLoop: "Loop (L)",
    lightboxSpeed: "Playback speed",

    libraryBatchEdit: "Batch edit",
    libraryBatchTitle: "Batch Edit ({0})",
    libraryBatchSummary: "{0} selected · {1} · {2} fav",
    libraryBatchTagsApplyAll: "Apply to all",
    libraryBatchTagsRemoveAll: "Remove from all",
    libraryBatchNotesCount: "{0}/{1} already have notes",
    libraryBatchNotesAppend: "Append",
    libraryBatchNotesReplace: "Replace",
    libraryBatchNotesClear: "Clear notes",
    libraryBatchNotesClearConfirm: "Clear personal notes from all {0} selected item(s)?",
    libraryBatchNotesReplaceWarn: "Replace mode will overwrite existing notes on {0} item(s).",
    libraryBatchApplyNotes: "Apply notes",
    libraryBatchCreateAndAdd: "New collection & add all…",
    libraryBatchApplied: "Applied",

    libraryDateCustom: "Custom",
    libraryDateFrom: "From",
    libraryDateTo: "To",
    libraryTimelineCalendar: "Calendar",
    libraryTimelineAllDates: "All dates",
    libraryTimelineNoDates: "No dated items",
    libraryTimelineFilterMonth: "Filter full month",
    libraryTimelineModeDay: "Day",
    libraryTimelineModeRange: "Range",
    libraryTimelineRangeHint: "Click start day, then end day",
    libraryTimelinePrevMonth: "Previous active month",
    libraryTimelineNextMonth: "Next active month",
    libraryGroupIsolate: "Filter this period",
    libraryGroupSelect: "Select group",
    libraryGroupDeselect: "Deselect group",
    librarySearchDateHint: "Supports date:YYYY-MM, date:YYYY-MM-DD, after:, before:",

    libraryCompare: "Compare (A/B)",
    compareTitle: "Compare A / B",
    compareSideBySide: "Side by side",
    compareSplitSlider: "Split slider",
    compareSwap: "Swap A ↔ B (S)",
    compareOnlyDiffs: "Show differences only",
    compareMetadataDiff: "Metadata & parameters diff",
    compareNoDiffs: "No metadata differences found between A and B.",
    compareField: "Field",
    comparePlaySync: "Play in sync (Space)",
    comparePauseSync: "Pause (Space)",
    compareRestartSync: "Restart both",
    compareFileSize: "File size",
    compareCreated: "Created",
    compareWorkflow: "Workflow",
    compareElapsed: "Runtime",
    compareCost: "Cost",
    comparePrompt: "Prompt",
    compareExpandedPrompt: "Expanded prompt",
    libraryShowInFolder: "Show in folder",
    libraryOpenOutputsFolder: "Open outputs folder",
    libraryRename: "Rename file",
    libraryRenamePlaceholder: "New filename…",
    libraryRenameError: "Could not rename file.",
    libraryExport: "Export…",
    exportTitle: "Export media to folder",
    exportScope: "Items to export",
    exportScopeSelected: "Selected ({0})",
    exportScopeFavorites: "All Favorites ({0})",
    exportScopeCollection: "Collection",
    exportDestLabel: "Destination folder",
    exportDestPlaceholder: "Choose or enter destination folder path…",
    exportBrowse: "Browse…",
    exportIncludeMeta: "Also copy .meta.json sidecar files",
    exportConflictLabel: "If file already exists",
    exportConflictSkip: "Skip existing",
    exportConflictRename: "Rename (_1, _2)",
    exportStart: "Export files",
    exportRunning: "Exporting…",
    exportDone: "Exported {0} file(s) ({1}){2}.",
    exportOpenDest: "Open folder",
    storageCleanupPreserveFavorites: "Preserve Favorites ({0} items · {1})",
    storageCleanupPreserveFavoritesHint: "Keeps favorited files, their tags/notes/collections, and linked job history while deleting everything else.",
    storageCleanupFavoritesBadge: "{0} favorite(s) protected ({1})",
    storageCleanupPreservedDone: " {0} favorite(s) preserved.",
    libraryCleanupPreset: "Cleanup: non-fav 30d+",
    libraryExcludeFavoritesChip: "Non-favorites only",

    modeEditor: "Video Editor",
    modeStudio: "Workflow Studio",
    studioEditMeta: "Edit in Studio (.meta)",
    studioCloneToCustom: "Clone to Custom",
    studioTabCustom: "Custom",
    studioTabClone: "Clone RunPod",
    studioTabComfy: "Comfy.org",
    studioTabImport: "Import JSON",
    studioSave: "Save",
    studioSaveAndRun: "Save & Open",
    studioSync: "Sync from Comfy.org",
    studioDelete: "Delete",
    studioDeleteRemoteConfirm: "Also delete remote workflow on Comfy.org",
    studioNodesTitle: "Graph Nodes",
    studioParamsTitle: "Form & Parameters (.meta)",
    studioPreviewTitle: "Live Preview",
    studioJsonMode: "JSON",
    studioVisualMode: "Visual",
    studioNoSelection: "Select a custom workflow, clone an official RunPod recipe, download from Comfy.org, or import an API JSON file.",
    studioDownloadAndEdit: "Download & Edit",
    studioImportedBadge: "Imported",
    studioDropJsonHint: "Drop a ComfyUI API JSON file here or click to browse",
    studioWidgetLabel: "Display Widget",
    studioRoleLabel: "Role",
    studioRoleNone: "None (plain field)",
    studioRolePrimaryPrompt: "Primary prompt",
    studioRolePromptModifier: "Prompt modifier",
    studioRoleRandomSeed: "Random seed (-1)",
    studioRoleEnhancerToggle: "Enhancer toggle",
    studioRoleBypassToggle: "Bypass toggle",
    studioRoleMediaImage: "Image input",
    studioRoleMediaVideo: "Video input",
    studioRoleMediaAudio: "Audio input",
    studioRoleResolutionSplit: "Resolution split",
    studioTargetReadonly: "Target (read-only)",
    studioChangeBinding: "Change binding…",
    studioKeyDuplicate: "This key is already used by another field.",
    studioKeyIdLabel: "Key (unique ID)",
    studioSectionLabel: "Section",
    studioSetPrimaryPrompt: "Set as Primary Prompt",
    studioPrimaryPromptBadge: "Primary Prompt",
    studioSearchOptionsPlaceholder: "Search options…",
    studioWildcardPrefix: "Wildcard prefix",
    studioMaxImages: "Max images",
    studioImageTargets: "Image target slots (ordered)",
    studioAddImageTarget: "+ Add LoadImage target…",
    studioAutoBindImages: "Auto-bind connected LoadImages",
    studioConsolidateImages: "Consolidate into 1 multi-image field",
    studioUnusedNode: "unused",
    studioSlotLabel: "Slot",
    studioUnsavedBadge: "Unsaved",
    studioRevert: "Revert",
    studioRevertTitle: "Revert unsaved changes?",
    studioRevertDesc: "All unsaved edits to this workflow will be discarded and restored to the last saved state.",
    studioRevertConfirm: "Revert changes",
    studioUnsavedLeaveTitle: "Unsaved changes",
    studioUnsavedLeaveDesc: "You have unsaved changes in this workflow. What would you like to do?",
    studioSaveAndContinue: "Save changes",
    studioDiscardChanges: "Discard changes",
    studioKeepEditing: "Keep editing",
    studioUndo: "Undo",
    studioRedo: "Redo",
    studioRecoveryFound: "Unsaved draft found from",
    studioRecoveryRestore: "Recover",
    studioRecoveryDismiss: "Dismiss",
    studioParentToggle: "Parent toggle (optional)",
    studioAdvancedParam: "Advanced (key / target / cast / splits)",
    studioPrependPrompt: "Prepend before main prompt",
    studioCastType: "Cast value",
    studioSplits: "Split WxH into targets (comma-separated)",
    studioAddParam: "+ Add parameter",
    studioAddPromptModifier: "Prompt Modifier (Style / Camera)",
    studioAddResolutionSplit: "Resolution Picker (splits WxH)",
    studioAddCustomParam: "Custom Parameter",
    studioBypassGroups: "Bypass Groups (optional toggles)",
    studioAddBypassGroup: "Add group",
    studioCreateBypassToggle: "Add toggle",
    studioMoreWorkflowMeta: "More settings (tags, order, endpoint)",
    studioDragToReorder: "Drag to reorder",
    studioStandardKeys: "Standard keys",
    studioValidate: "Validate",
    studioValidationPassed: "Workflow valid — no issues found",
    studioValidationErrors: "errors",
    studioValidationWarnings: "warnings",
    studioValidationInfos: "suggestions",
    studioAutoFix: "Auto-fix",
    studioAutoFixAll: "Auto-fix all",
    studioJumpToCard: "Go to field",
    studioSaveAnyway: "Save anyway",
    studioReviewIssues: "Review & fix",
    studioSaveValidationTitle: "Issues found before saving",
    studioSeedRandomHint: "Use -1 for a random seed on each run",
    editorTitle: "Video Editor",
    editorSources: "Selected Clips",
    editorAddFromOutputs: "Add from Outputs",
    editorAddAllFull: "Add all to timeline",
    editorEmptyTitle: "No videos in the editor yet",
    editorEmptyHint: "Select one or more videos in Outputs (multi-select or inspector) to trim and join them here.",
    editorGoToOutputs: "Browse Outputs",
    editorTrimIn: "In",
    editorTrimOut: "Out",
    editorSetIn: "Set In (I)",
    editorSetOut: "Set Out (O)",
    editorResetTrim: "Reset trim",
    editorPlaySelection: "Loop selection",
    editorStepBack: "Step back 1 frame (←)",
    editorStepForward: "Step forward 1 frame (→)",
    editorSelectedDuration: "Selection",
    editorAddCutToTimeline: "Add cut to timeline",
    editorAddFullToTimeline: "Add full clip",
    editorUpdateSegment: "Update segment",
    editorCancelEditSegment: "Cancel edit",
    editorMuteSegment: "Mute audio",
    editorTimelineTitle: "Join Sequence",
    editorTimelineEmpty: "Preview a clip above, mark In / Out points (optional), and add segments to build your video.",
    editorTimelineTotal: "{0} segment(s) · Total {1}",
    editorClearTimeline: "Clear sequence",
    editorExportTitle: "Export Video",
    editorFilename: "Output filename",
    editorSaveToOutputs: "Save to Outputs library",
    editorSubfolder: "Outputs subfolder",
    editorDownloadFile: "Download file via browser/app",
    editorDestinationRequired: "Enable 'Save to Outputs' or 'Download' to export.",
    editorModeLabel: "Processing mode",
    editorModeReencode: "Normalized (frame-accurate)",
    editorModeCopy: "Fast stream copy (if compatible)",
    editorFormatLabel: "Format",
    editorQualityLabel: "Quality",
    editorQualityHigh: "High",
    editorQualityBalanced: "Balanced",
    editorQualityCompact: "Compact",
    editorResolutionLabel: "Resolution",
    editorResolutionAuto: "Auto (max)",
    editorResolutionFirst: "Match first clip",
    editorFitLabel: "Aspect fit",
    editorFitContain: "Contain (letterbox)",
    editorFitCover: "Cover (center crop)",
    editorIncludeAudio: "Include audio tracks",
    editorExportBtn: "Render & Export",
    editorRendering: "Rendering…",
    editorRenderDone: "Video rendered successfully!",
    editorRenderCancelled: "Render cancelled.",
    editorOpenInOutputs: "View in Outputs",
    editorExportToFolder: "Export to folder…",
    editorRevealFile: "Show in folder",
    editorDuplicateSegment: "Duplicate segment",
    editorMoveLeft: "Move earlier",
    editorMoveRight: "Move later",
    editorRemoveSource: "Remove from sources",
    editorNoAudioTrack: "No audio",
    libraryEditVideos: "Cut / Join ({0})",
    libraryEditVideo: "Cut / Edit video",
    libraryEditVideosTooltip: "Open selected video(s) in the Video Editor",
    editorModeTrimClip: "Trim Clip",
    editorModeSequencePreview: "Preview Assembled",
    editorPreviewSequenceBtn: "Preview Sequence",
    editorSequenceSegmentCounter: "Segment {0} / {1}",
    editorSequenceLoop: "Loop sequence",
    editorSequenceRestart: "Restart",
    editorSequencePrev: "Previous segment",
    editorSequenceNext: "Next segment",
    editorDragToReorder: "Drag to reorder",
    editorEditSegmentCut: "Edit cut",
    editorSaveProject: "Save Project",
    editorSaveProjectTitle: "Save Video Editor Project",
    editorProjectNamePlaceholder: "Project name…",
    editorProjectSaved: "Project saved",
    editorOpenProject: "Open Project",
    editorExportProjectFile: "Export .iviaiproj.json",
    editorImportProjectFile: "Import .iviaiproj.json",
    editorAutosaveBanner: "An autosaved editing session is available ({0} segment(s) · {1}).",
    editorAutosaveRestored: "Restore autosave",
    editorAutosaveSavedAt: "Autosaved",
    editorProjectsTabDrafts: "Saved Drafts ({0})",
    editorProjectsTabOutputs: "Exported Videos (.iviaiproj.json) ({0})",
    editorProjectsEmptyDrafts: "No saved project drafts yet.",
    editorProjectsEmptyOutputs: "No exported videos with .iviaiproj.json project files found yet.",
    editorProjectsAutosaveLabel: "Latest Autosave",
    editorProjectsMissingBadge: "{0} missing clip(s)",
    editorProjectsMissingWarning: "Some original source clips from this project are missing from Outputs and were skipped: {0}",
    editorRestoreFromMeta: "Restore Project in Editor",
    editorDownloadProjectFile: "Download .iviaiproj.json",
    editorProjectFileSavedHint: "Project file saved: {0}",
    editorConfirmRestoreTitle: "Editor already has an active project",
    editorConfirmRestoreBody: "Load '{0}' ({1} segment(s) · {2}) by replacing your current workspace or appending to the existing sequence?",
    editorConfirmReplace: "Replace current project",
    editorConfirmAppend: "Append to sequence",
    editorProjectDeleteConfirm: "Delete saved project '{0}'?",
    editorImportInvalidFile: "Could not import project file: invalid or unsupported .iviaiproj.json.",
    editorUndo: "Undo (Ctrl+Z)",
    editorRedo: "Redo (Ctrl+Y)",
    editorSegmentEffectsTitle: "Segment #{0} Effects",
    editorEffectsBtn: "Speed, Direction & Audio Effects",
    editorResetEffects: "Reset effects",
    editorSpeedLabel: "Speed",
    editorDirectionLabel: "Direction",
    editorDirNormal: "Normal",
    editorDirReverse: "Reverse",
    editorDirBoomerang: "Boomerang",
    editorReverseLimitHint: "Max {0}s for Reverse / Boomerang",
    editorVolumeLabel: "Volume",
    editorFadeInLabel: "Fade In",
    editorFadeOutLabel: "Fade Out",
    editorTransitionLabel: "Transition",
    editorTransNone: "Cut (None)",
    editorTransFade: "Crossfade",
    editorTransFadeBlack: "Fade Black",
    editorTransWipeLeft: "Wipe Left",
    editorTransWipeRight: "Wipe Right",
    editorTransSlideLeft: "Slide Left",
    editorTransDissolve: "Dissolve",
    editorTransitionDuration: "Duration",
    editorTransitionClamped: "Effective duration clamped to {0}s",
    editorApplyTransitionAll: "Apply to all cuts",
    editorPreviewReverseNotice: "Reverse / Boomerang plays forward in preview — applied on render",
    editorPreviewVolBoostNotice: "Volume >100% boost applied on render",
    editorBadgeFade: "Fade",
    editorJumpLastFrame: "Jump to last frame (End)",
    editorCaptureFrame: "Capture Frame",
    editorCaptureSaveFrames: "Save PNG to Outputs (frames/)",
    editorCaptureUseWorkflow: "Use as Workflow Input",
    editorCaptureCopy: "Copy Frame to Clipboard",
    editorCaptureDownload: "Download PNG",
    editorFrameSavedToast: "Frame saved to Outputs: {0}",
    editorFrameCopiedToast: "Frame copied to clipboard",
    editorFrameCopyFailed: "Could not copy frame to clipboard",
    editorSplitAtPlayhead: "Split",
    editorSplitHint: "Split segment at current playhead",
    editorSplitToast: "Split at {0}",
    editorUseVideoInWorkflow: "Use in Workflow",
    editorNoWorkflowInputSlot: "The active workflow has no compatible input slot for this media.",
    editorWorkflowNoImageSlot: "Active workflow has no image input slot",
    editorAddImageBtn: "Add Image",
    editorPickImageTitle: "Add Image Card from Outputs",
    editorNoImagesFound: "No images found in Outputs.",
    editorImageDurationLabel: "Card Duration (s)",
    editorAddImageToTimeline: "Add Image to Sequence",
    editorKenBurnsLabel: "Motion (Ken Burns)",
    editorKbNone: "Static",
    editorKbZoomIn: "Zoom In",
    editorKbZoomOut: "Zoom Out",
    editorKbPanLeft: "Pan Left",
    editorKbPanRight: "Pan Right",
    editorTextOverlayLabel: "Text / Caption Overlay",
    editorTextPlaceholder: "Type caption or title text…",
    editorTextTop: "Top",
    editorTextCenter: "Center",
    editorTextBottom: "Bottom",
    editorTextSize: "Size",
    editorTextBoxOpacity: "Box",
    editorTextClear: "Clear text",
    editorAudioTrackTitle: "External Audio Track",
    editorAudioPickOutputs: "Pick from Outputs",
    editorAudioUpload: "Upload Audio",
    editorAudioNoFiles: "No audio files found in Outputs.",
    editorAudioDuckingLabel: "Video Audio",
    editorAudioOffsetLabel: "Offset (s)",
    editorAudioLoopLabel: "Loop audio",
    editorAudioDisabledGifHint: "External audio is disabled for GIF/WebP export.",
    editorHwAccelLabel: "Encoder",
    editorHwAuto: "Auto (GPU if available)",
    editorHwCpu: "CPU (libx264)",
    editorAnimatedNoAudioHint: "GIF and WebP are silent animated image formats.",
    editorImageBadge: "IMG",
    ctxUseAudioInEditor: "Use as Audio Track in Editor",
    editorAudioAddedToast: "Audio track set in Video Editor: {0}",

    librarySortLongest: "Longest duration",
    librarySortShortest: "Shortest duration",
    cardInEditor: "In Editor",
    cardAddToEditor: "Add to Video Editor",
    cardAlreadyInEditor: "Already in Video Editor",
    cardEditableProject: "Editable .iviaiproj.json project",
    cardHasAudio: "Contains audio",
    editorAddedToast: "Added {0} video(s) to Video Editor",
    editorOpenNow: "Open Editor",
    ctxAddToEditor: "Add to Video Editor",
    ctxOpenInEditor: "Open in Video Editor",
    ctxCompareWithSelected: "Compare A/B with selected",
    ctxCopyPrompt: "Copy prompt",
    ctxCopyExpandedPrompt: "Copy expanded prompt",
    ctxCopyParams: "Copy parameters (JSON)",
    ctxCopyPath: "Copy file path",
    ctxCopyImage: "Copy image",
    ctxPathCopied: "File path copied",
    ctxImageCopied: "Image copied to clipboard",
    ctxFilterWorkflow: "Filter by this workflow",
    ctxFilterDay: "Filter by this day",
    ctxCollections: "Collections",
    ctxLoadingMeta: "Loading metadata…",
    ctxBatchHeader: "{0} selected items",
    ctxBatchAddToEditor: "Add {0} video(s) to Editor",
    ctxBatchOpenInEditor: "Open {0} video(s) in Editor",
    wildcardsManager: "Wildcards Manager",
    wildcardsManageBtn: "Manage",
    wildcardsSaveSelection: "Save as wildcard",
    wildcardsSearchPlaceholder: "Search key…",
    wildcardsSearchContent: "Search inside items",
    wildcardsFilterAll: "All",
    wildcardsFilterCustom: "Custom",
    wildcardsFilterOverrides: "Overrides",
    wildcardsFilterGarage: "Garage",
    wildcardsFilterWorkflow: "Workflow",
    wildcardsNew: "New",
    wildcardsImport: "Import",
    wildcardsExport: "Export",
    wildcardsInsertPrompt: "Insert in prompt",
    wildcardsCopyToken: "Copy token",
    wildcardsTokenCopied: "Copied",
    wildcardsCustomizeOverride: "Customize (Override)",
    wildcardsCloneCustom: "Clone",
    wildcardsRestoreDefault: "Restore default",
    wildcardsRename: "Rename",
    wildcardsDelete: "Delete",
    wildcardsModeVisual: "Visual",
    wildcardsModeCode: "Code (YAML/TXT)",
    wildcardsGarageNotice: "Synced from ComfyUI-Garage (read-only). Click Customize to create a safe user override that survives sync updates.",
    wildcardsOverrideNotice: "Overriding Garage default ({0} items). Restoring removes your override and reverts to Garage.",
    wildcardsAddItem: "Add item",
    wildcardsPasteList: "Paste list",
    wildcardsPastePlaceholder: "Paste one entry per line…",
    wildcardsPasteApply: "Add lines",
    wildcardsDeduplicate: "Deduplicate",
    wildcardsSortAZ: "Sort A–Z",
    wildcardsAiGenerate: "AI Generate",
    wildcardsFilterItems: "Filter items…",
    wildcardsUnsaved: "Unsaved changes",
    wildcardsDiscard: "Discard",
    wildcardsSave: "Save",
    wildcardsSaved: "Saved",
    wildcardsPlaygroundTitle: "Live Playground",
    wildcardsPlaygroundTemplate: "Test template",
    wildcardsPlaygroundCount: "Samples",
    wildcardsPlaygroundSeed: "Seed (auto)",
    wildcardsPlaygroundReroll: "Re-roll",
    wildcardsPlaygroundUnresolved: "Unresolved:",
    wildcardsPlaygroundDirtyHint: "Testing saved version — save edits to preview changes",
    wildcardsUsedBy: "Used by",
    wildcardsUsedByNone: "No references found in wildcards or workflows",
    wildcardsNoSelection: "Select a wildcard from the tree or create a new one.",
    wildcardsCreateTitle: "Create new wildcard",
    wildcardsKeyLabel: "Wildcard key (e.g. custom/lighting/neon)",
    wildcardsCreateBtn: "Create",
    wildcardsConfirmDiscard: "Discard unsaved changes?",
    wildcardsConfirmDelete: "Delete user wildcard __{0}__?",
    wildcardsConfirmRestore: "Remove your override for __{0}__ and restore Garage default?",
    wildcardsAiTitle: "AI Wildcard Generator",
    wildcardsAiPromptPlaceholder: "Describe entries to generate (e.g. moody neon night alleys)…",
    wildcardsAiCount: "Count",
    wildcardsAiUseSyntax: "Use {a|b} variation syntax",
    wildcardsAiRun: "Generate",
    wildcardsAiAddSelected: "Add {0} selected",
    wildcardsAiNeedLlm: "Configure an LLM in Settings → Prompt Assist to use AI generation.",
    wildcardsAiOpenSettings: "Open LLM Settings",
    wildcardsImportTitle: "Import / Export Wildcards",
    wildcardsImportChooseFile: "Choose .yaml / .txt file",
    wildcardsImportNamespace: "Target namespace",
    wildcardsImportConflict: "On key conflict",
    wildcardsConflictRename: "Rename (keep both)",
    wildcardsConflictSkip: "Skip existing",
    wildcardsConflictOverwrite: "Overwrite",
    wildcardsImportPrefixYaml: "Prefix YAML keys with target namespace",
    wildcardsImportRun: "Import",
    wildcardsExportScope: "Scope",
    wildcardsExportAllUser: "All custom wildcards",
    wildcardsExportSelectedKey: "Selected key",
    wildcardsExportFormat: "Format",
    wildcardsExportDownload: "Download file",
    wildcardsExpandAll: "Expand all",
    wildcardsCollapseAll: "Collapse all",
    wildcardsFolderToggleHint: "Click or double-click to expand/collapse",
  },

  it: {
    appName: "IVIai Studio",
    tagline: "Hub per workflow ComfyUI",
    language: "Lingua",

    execute: "Genera",
    outputsTitle: "Output",
    hideOutputs: "Nascondi output",
    showOutputs: "Mostra output",
    zoomIn: "Ingrandisci",
    zoomOut: "Riduci",
    zoomReset: "Ripristina zoom (100%)",
    settingsTabAbout: "Informazioni e Licenza",
    aboutSectionTitle: "Licenza e Attribuzione",
    aboutDerivedFrom: "Derivato da ForgeHub (c) 2025 huchukato",
    aboutLicenseSummary: "Distribuito con Business Source License 1.1 (BSL 1.1), con transizione ad Apache License 2.0 dopo 24 mesi dal primo rilascio pubblico di ciascuna versione.",
    aboutLicenseTab: "LICENSE (BSL 1.1)",
    aboutNoticeTab: "NOTICE",
    aboutCopy: "Copia",
    aboutCopied: "Copiato",
    aboutStatusTitle: "Visualizza licenza e note legali",
    outputsHiddenNotice: "Media output nascosti",
    filter_all: "Tutti",
    filter_image: "Immagini",
    filter_video: "Video",
    filter_audio: "Audio",
    promptAssist: "Assist prompt",
    workflowDoc: "Guida",
    workflowDocTitle: "Guida Workflow",
    workflowDocPin: "Fissa pannello",
    workflowDocUnpin: "Sgancia pannello",
    workflowDocToc: "Indice",
    workflowDocCopy: "Copia",
    workflowDocCopied: "Copiato",
    workflowDocInsertPrompt: "Usa nel Prompt",
    workflowDocApplyPreset: "Applica Ricetta",
    workflowDocPresetApplied: "Applicata!",
    workflowDocLoading: "Caricamento guida...",
    workflowDocEmpty: "Nessuna documentazione disponibile per questo workflow.",
    collapseSidebar: "Nascondi pannello workflow",
    expandSidebar: "Mostra pannello workflow",
    settings: "Impostazioni",
    library: "Libreria",
    jobsGenerating: "in generazione",
    jobsQueued: "in coda / cold start",
    jobsDownloading: "download in corso",
    jobsHistory: "Cronologia job",
    jobsActive: "Attivi",
    jobsCancelAll: "Annulla tutti",
    jobsAll: "Tutti",
    jobsSuccess: "Completati",
    jobsError: "Falliti",
    jobsCancelled: "Annullati",
    jobsSearch: "Cerca prompt, modello o errore…",
    jobsEmpty: "Nessun job registrato.",
    importToForm: "Importa nel modulo",
    usePromptOnly: "Usa solo il prompt",
    openFullHistory: "Apri cronologia completa",
    fileRemoved: "File rimosso",
    downloadSize: "Download",
    execTime: "Esecuzione",
    queueTime: "Coda",
    batchQueueTime: "Coda batch",
    downloadTime: "DL",
    totalTime: "Totale",
    parametersLabel: "Parametri",
    missingInputsNotice: "Parametri importati, ma alcuni file di input non sono più su disco: {0}",
    workflowMissingNotice: "Il workflow '{0}' non è più disponibile nel catalogo.",
    resetDefaults: "Ripristina default",
    resetDefaultsTitle: "Ripristina i parametri predefiniti di questo workflow",
    stop: "Stop",
    loadingWorkflows: "Caricamento workflow…",
    outputsEmpty: "I media generati\nappaiono qui",

    searchWorkflows: "Cerca workflow…",
    noWorkflows: "Nessun workflow in questa categoria.",
    favoritesOnly: "Solo preferiti",
    addFavorite: "Aggiungi ai preferiti",
    removeFavorite: "Rimuovi dai preferiti",
    noFavoriteWorkflows: "Nessun workflow preferito.",
    showAllWorkflows: "Mostra tutti i workflow",
    workflowsSection: "Workflow",
    favoritesOnlyDefaultLabel: "Mostra solo i workflow preferiti per impostazione predefinita",
    favoritesOnlyDefaultHint: "Imposta lo stato iniziale della casella 'Solo preferiti' nella barra laterale all'avvio di IVIai Studio.",
    filterAll: "Tutti",
    filterV2: "V2",
    filterV1: "V1",
    hideMigratedV1: "Nascondi V1 migrati a V2",
    ephemeralV2Notice: "Workflow V1 — verrà eseguito tramite traspilazione V2 effimera su questo worker solo-V2.",
    categories: { agent: "Agent", video: "Video", image: "Immagine", audio: "Audio", other: "Altro" },

    secPrompt: "Prompt",
    secEnhancer: "Enhancer (QwenVL)",
    secGeneration: "Generazione",
    secPost: "Post-processing",
    secAdvanced: "Avanzate",
    sizeAutoHint: "Segue automaticamente le proporzioni dell'immagine di input",
    postPassthrough: "Disattivato",
    qualityCompact: "Compatta (60)",
    qualityStandard: "Standard (75)",
    qualityHigh: "Alta (90)",
    secParameters: "Parametri",
    enhancerBadge: "il prompt passa da QwenVL-Mod",
    enhancerPreviewBtn: "Migliora",
    enhancerPreviewing: "Miglioramento…",
    enhancerAutoDisabledNote: "QwenVL del worker è stato disattivato automaticamente dopo Migliora manuale per evitare un doppio miglioramento — riattivalo se vuoi.",
    enhancerCancel: "Annulla",
    enhancerRunningStatus: "Miglioramento prompt… ({0}s)",
    enhancerReadyTitle: "Miglioramento pronto",
    enhancerConflictWarning: "Hai modificato il prompt mentre il miglioramento era in corso.",
    enhancerOriginalLabel: "Originale inviato",
    enhancerSuggestedLabel: "Suggerito (modificabile)",
    enhancerApplyBtn: "Applica",
    enhancerAppendBtn: "Aggiungi in coda",
    enhancerRetryBtn: "Riprova",
    enhancerDiscardBtn: "Scarta",
    enhancerRestoreOriginalBtn: "Ripristina originale",
    enhancerViewOriginalBtn: "Vedi originale",
    enhancerHideOriginalBtn: "Nascondi originale",
    enhancerRestoredOriginalLabel: "Originale prima del miglioramento",
    enhancerPendingBannerRunning: "Miglioramento prompt in corso ({0}s)…",
    enhancerPendingBannerReady: "Miglioramento prompt pronto per la revisione",
    enhancerExecuteRunningConfirm: "Un miglioramento del prompt è ancora in corso. Eseguire comunque il job con il prompt attuale?",
    enhancerExecuteReadyConfirm: "C'è un suggerimento di miglioramento non ancora applicato. Eseguire comunque con il prompt attuale?",
    translatorAutoBackTranslate: "Traduci indietro",
    translatorAutoBackTranslateTitle: "Traduci automaticamente il prompt inglese migliorato nella tua lingua per verifica",
    seedModeAuto: "Auto",
    seedModeFixed: "Fisso",
    seedModeAutoTitle: "Casuale automatico dopo ogni esecuzione (e per elemento del lotto)",
    seedModeFixedTitle: "Seed fisso (rimane invariato tra le esecuzioni)",
    seedRollNowTitle: "Genera un nuovo seed casuale ora",
    seedUseImportedOriginal: "Usa seed originale del job ({0})",
    seedAutoTag: "auto",
    enhancerSendImages: "Invia immagini di riferimento all'LLM (Vision)",
    enhancerSendImagesHint: "Allega le immagini di input per migliorare prompt I2V/Edit; usa solo testo se il modello non supporta vision.",
    storyboardVisualBtn: "Storyboard",
    storyboardRawTextBtn: "Testo grezzo",
    storyboardTitle: "Storyboard",
    storyboardTitleLtx: "Storyboard LTX",
    storyboardSceneSingular: "scena",
    storyboardScenePlural: "scene",
    storyboardEach: "ciascuna",
    storyboardAuto: "auto",
    storyboardAddScene: "Aggiungi scena",
    storyboardSceneBadge: "Scena",
    storyboardScenePlaceholder: "Descrivi la scena #{0}...",
    storyboardDurationTitle: "Durata scena in secondi (vuoto = divisione uniforme)",
    storyboardMoveUp: "Sposta su",
    storyboardMoveDown: "Sposta giù",
    storyboardRemoveScene: "Rimuovi scena",
    storyboardReplaceKeyframe: "Sostituisci keyframe da disco",
    storyboardUploadKeyframe: "Carica keyframe da disco",
    storyboardPickKeyframe: "Scegli immagine o fotogramma da Output",
    storyboardClearKeyframe: "Rimuovi keyframe",
    storyboardEnhanceAllBtn: "Migliora storyboard",
    storyboardEnhanceSceneBtn: "Migliora scena",
    storyboardEnhanceAllRunning: "Miglioramento storyboard… ({0}s)",
    storyboardAllReadyTitle: "Miglioramento storyboard pronto",
    storyboardAllApplyBtn: "Applica tutto",
    storyboardRestoreAllBtn: "Ripristina storyboard originale",
    translatorBtn: "Traduci",
    translatorTitle: "Traduttore Prompt",
    balancesRefreshTitle: "Aggiorna saldi",
    balanceRunpodTooltip: "Saldo RunPod ({0}) — clicca per aggiornare",
    balanceComfyPortalTooltip: "Crediti Comfy.org non disponibili via API — apri platform.comfy.org",
    balanceComfyCreditsTooltip: "Crediti Comfy.org — clicca per aggiornare",
    balanceGTranslateTooltip: "Quota gratuita mensile Google Cloud Translate (conteggio locale): {0} / 500.000 caratteri usati",
    balanceGTranslateOverTooltip: "Stima mensile Google Cloud Translate (conteggio locale): {0} caratteri (~${1})",
    balanceUnavailable: "Non disponibile",
    translatorSectionTitle: "Traduttore Prompt",
    translatorNativeLang: "Lingua nativa",
    translatorNativeAuto: "Auto (SO: {0})",
    translatorProvider: "Motore di traduzione",
    translatorProviderGoogleFree: "Google Traduttore (Gratuito)",
    translatorProviderGoogleCloud: "Google Cloud Translation API",
    translatorProviderGemini: "Google Gemini (AI Studio)",
    translatorProviderLlm: "IVIai Studio LLM",
    translatorGoogleCloudKey: "API Key Google Cloud",
    translatorGoogleCloudMonthlyChars: "Uso mensile: {0} / 500.000 caratteri",
    translatorGeminiKey: "API Key Gemini",
    translatorGeminiModel: "Modello Gemini",
    translatorGeminiModelsRefresh: "Carica modelli",
    translatorGeminiModelCustom: "Personalizzato / manuale...",
    translatorGeminiModelsLoading: "Caricamento modelli...",
    translatorLlmStatusOk: "LLM configurato",
    translatorLlmStatusMissing: "LLM non configurato",
    translatorOpenLlmSettings: "Configura LLM",
    translatorTestBtn: "Testa traduzione",
    translatorTesting: "Test in corso…",
    translatorTestOk: "OK: {0}",
    translatorAutoTranslate: "Auto-traduci",
    translatorTranslateNow: "Traduci ora",
    translatorApplyBtn: "Applica al Prompt",
    translatorRevertBtn: "Ripristina",
    translatorTranslating: "Traduzione…",
    translatorSynced: "Sincronizzato",
    translatorPaused: "In pausa",
    translatorDivergenceBanner: "Il prompt in inglese è stato modificato esternamente.",
    translatorDivergenceUpdateNative: "Aggiorna testo nativo",
    translatorDivergenceKeepNative: "Mantieni testo precedente",
    translatorFallbackGoogleFree: "Usa Google Traduttore (Gratuito) ora",
    translatorVisualContext: "Usa immagine selezionata come contesto visivo",
    translatorDirNativeToEn: "Traduci {0} → English",
    translatorDirEnToNative: "Traduci English → {0}",
    translatorSaveDefault: "Salva come predefinito",
    translatorSavedDefault: "Salvato",
    translatorPlaygroundTitle: "Playground di traduzione",
    translatorPlaygroundClear: "Pulisci",
    translatorPlaygroundInsert: "Inserisci nel principale",
    translatorPlaygroundCollapse: "Comprimi playground",
    translatorPlaygroundExpand: "Espandi playground",
    translatorMediaPanelTitle: "Media di Input del Job",
    translatorMediaEmpty: "Trascina immagini/video qui o importa dagli Output",
    translatorFromOutputs: "Dagli Output",
    translatorUploadMedia: "Carica",
    translatorDescribeImage: "Descrivi (QwenVL)",
    translatorDescribingImage: "Descrizione…",
    translatorDescribeImageTooltip: "Estrai la descrizione in inglese dall'immagine selezionata tramite Qwen3.8-27B-Heretic e aggiungila al prompt inglese",
    translatorInsertRef: "Inserisci rif.",
    translatorNativePromptLabel: "Prompt nativo ({0})",
    translatorFloatMode: "Pannello flottante",
    translatorModalMode: "Vista modale",
    history: "Cronologia",
    historyLoading: "Caricamento…",
    historyEmpty: "Nessun prompt salvato negli output",
    noPrompt: "(nessun prompt)",
    promptTrace: "Traccia prompt",
    traceFills: "si popola a fine generazione",
    traceBody: "Qui compaiono il prompt espanso (wildcard) e quello finale QwenVL.",
    uploadVideo: "Carica video",
    changeVideo: "Cambia",
    uploadAudio: "Carica audio",
    changeAudio: "Cambia",
    noParams: "Nessun parametro dichiarato nel .meta.json di questo workflow.",

    selectMultiple: "Selezione multipla",
    exitSelection: "Esci dalla selezione",
    selectAll: "Seleziona tutto",
    deselectAll: "Deseleziona tutto",
    downloadZip: "Scarica ZIP",
    download: "Scarica",
    cancel: "Annulla",
    delete: "Elimina",
    deleting: "Eliminazione…",
    useAsInput: "Usa come immagine di input",
    outputsEmptyLib: "Gli output generati appariranno qui.",
    previous: "Precedente (←)",
    next: "Successivo (→)",
    capturing: "Cattura…",
    setCurrentFrame: "Usa frame corrente",
    setLastFrame: "Usa ultimo frame come riferimento",
    useAsRef: "Usa come riferimento",
    uploadFromDisk: "Disco",
    pickFromOutputs: "Outputs",
    pickFromOutputsTitle: "Scegli immagine o frame video dagli Output",
    pickMediaFromOutputsTitle: "Scegli dagli Output",
    pickerBannerTitle: "Selezione per: {0}",
    pickerBannerImageHint: "Clicca un'immagine per selezionarla, o apri un video per catturare un frame",
    pickerBannerMediaHint: "Clicca un elemento per selezionarlo per questo campo",
    pickerCancel: "Annulla selezione",
    pickerCaptureFrameBadge: "Cattura frame",
    pickerContinueTitle: "Continuare a selezionare immagini?",
    pickerContinueBody: "Aggiunto a {0} ({1}/{2}). {3} spazio/i ancora disponibile/i. Vuoi continuare a selezionare dagli Output o concludere e tornare indietro?",
    pickerContinueAction: "Continua selezione",
    pickerFinishAction: "Concludi e torna indietro",
    useAsInputChooseTarget: "Invia al campo di input",
    useAsInputAddedToast: "Aggiunto a {0}",
    openViewer: "Apri visualizzatore",
    generationDetails: "Dettagli generazione",
    toggleDetails: "Mostra/nascondi dettagli (I)",
    copy: "Copia",
    copied: "Copiato",
    promptApplied: "Prompt applicato",
    noJobMetadata: "Nessuna cronologia trovata per questo file.",
    embeddedMetaBadge: "Metadati file",
    inputsUsed: "Input utilizzati",
    jobOutputs: "Output di questo job",
    openInHistory: "Apri in cronologia",
    removeFromHistory: "Rimuovi dalla cronologia",
    removeFromHistoryConfirm: "Rimuovere questo job dalla cronologia? Il file su disco verrà mantenuto.",
    promptLabel: "Prompt",
    expandedPromptLabel: "Prompt espanso",
    fileSizeLabel: "Dimensione file",
    createdAtLabel: "Creato",
    galleryModeLabel: "Galleria output",
    galleryModeContinuous: "Lista continua",
    galleryModePaged: "Paginata",
    galleryPageSize: "Elementi per pagina",
    loadMore: "Carica altri ({0} rimanenti)",
    loadingMore: "Caricamento…",
    pageOf: "Pagina {0} / {1}",
    prevPage: "Prec",
    nextPage: "Succ",
    repeatCountTitle: "Numero di ripetizioni (1–500)",
    batchLabel: "Lotto",
    batchStopRemaining: "Ferma in attesa",
    batchStopRemainingTitle: "Interrompe le esecuzioni rimanenti (i job già in corso proseguono salvo annullamento individuale)",
    batchSettingsLabel: "Esecuzione in lotto",
    batchConcurrencyLabel: "Job concorrenti max",
    batchConfirmLabel: "Conferma lotto da",
    batchConfirmHint: "0 = non chiedere",
    batchConfirmPrompt: "Avviare {0} esecuzioni di \"{1}\"? (Le rimanenti possono essere fermate in qualsiasi momento.)",

    runpodServerless: "RunPod (Serverless / Pod)",
    apiKey: "API Key",
    apiKeySet: "(impostata — vuoto = mantieni)",
    getApiKey: "Ottieni la tua API key →",
    endpointId: "Endpoint ID o URL del Pod",
    detect: "Rileva dall'account",
    detecting: "Rilevamento…",
    noEndpoints: "Nessun endpoint trovato su questo account",
    pickEndpoint: "— scegli un endpoint —",
    switchEndpoint: "Cambia endpoint RunPod",
    refreshEndpoints: "Aggiorna",
    openRunpodSettings: "Impostazioni RunPod",
    endpointNotInList: "Endpoint attuale non trovato nell'elenco attivo",
    endpointNotSet: "non impostato",
    chatLlm: "Chat (LLM)",
    service: "Servizio",
    openaiCompat: "Endpoint OpenAI-compatible",
    selectModel: "— scegli un modello —",
    customModel: "Custom (scrivi a mano)",
    saveKeyHint: "Salva la API key qui sotto per elencare i modelli.",
    runpodKeyHint: "Usa la API key RunPod qui sopra — il billing è per-token sul tuo account RunPod.",
    s3Section: "Storage output (S3)",
    s3ModeLabel: "Modalità offload S3",
    s3ModeAuto: "Auto (Volume dell'endpoint)",
    s3ModeRunpodVolume: "Volume S3 RunPod dedicato",
    s3ModeCloudflareR2: "Cloudflare R2 / S3 personalizzato",
    s3ModeOff: "Disabilitato",
    s3EndpointUrl: "URL endpoint",
    s3BucketName: "Nome bucket",
    s3Region: "Regione",
    s3CleanupAfterDownload: "Elimina file remoto dopo il download",
    s3TestConnection: "Testa connessione S3",
    s3Testing: "Test in corso…",
    s3TestOk: "Connessione S3 OK",
    s3DedicatedVolumePick: "Seleziona volume RunPod con S3…",
    s3RefreshVolumes: "Aggiorna",
    s3NoS3Volumes: "Nessun volume RunPod con S3 trovato",
    s3OffHint: "Gli output Serverless >10 MB richiedono S3 (i Pod no).",
    s3Hint: "Serve per scaricare i video grandi — vengono caricati sul network volume dell'endpoint. Le credenziali si creano nella console RunPod.",
    s3AccessId: "S3 Access ID",
    s3AccessSecret: "S3 Access Secret",
    s3Volume: "Network volume ID",
    s3Datacenter: "Datacenter",
    s3Detect: "Rileva dall'endpoint",
    s3Detecting: "Rilevamento…",
    s3AutoFilled: "Compilato automaticamente da {0}",
    s3NoVolume: "Nessun network volume collegato a questo endpoint",
    s3EndpointNotFound: "Endpoint non trovato in questo account RunPod",
    save: "Salva",
    saving: "Salvataggio…",
    close: "Chiudi",
    settingsGroupLocal: "IVIai Studio (Locale)",
    settingsGroupRemote: "Remoto e Integrazioni",
    settingsTabLocal: "Aspetto e Interfaccia",
    settingsTabStorage: "Archiviazione e Dati",
    settingsTabRunpod: "RunPod e S3",
    settingsTabComfyCloud: "Comfy Cloud",
    comfyCloudTitle: "Comfy Cloud (cloud.comfy.org)",
    comfyCloudBaseUrl: "URL base",
    comfyCloudBaseUrlHint: "Predefinito: https://cloud.comfy.org (oppure URL di un Comfy API Deployment).",
    comfyCloudSendPartnerKey: "Invia API key ai Partner Nodes (api_key_comfy_org)",
    comfyCloudSendPartnerKeyHint: "Richiesto dai Partner Nodes a pagamento (Gemini, OpenAI, Seedream, ecc.) su cloud.comfy.org. Consuma crediti dal tuo account Comfy.org.",
    comfyCloudCustomHostKeyWarning: "Attenzione: l'URL configurato non è https://cloud.comfy.org. La tua API key verrà inviata in extra_data a questo host personalizzato.",
    studioPartnerKeyLabel: "Chiave Partner Nodes (api_key_comfy_org)",
    studioPartnerKeyInherit: "Eredita da Impostazioni",
    studioPartnerKeyEnabled: "Invia sempre",
    studioPartnerKeyDisabled: "Non inviare mai",
    comfyCloudRemoteCleanup: "Pulizia media remoti dopo il download",
    comfyCloudRemoteCleanupHint: "Elimina automaticamente gli asset remoti su Comfy Cloud dopo il download locale.",
    remoteCleanupOff: "Disattivato (mantieni media remoti)",
    remoteCleanupOutputs: "Elimina solo gli output remoti",
    remoteCleanupAll: "Elimina output remoti e input caricati",
    studioRemoteCleanupLabel: "Pulizia media remoti",
    studioRemoteCleanupInherit: "Eredita da Impostazioni",
    studioRemoteCleanupHint: "Elimina gli asset remoti su Comfy.org solo dopo il download locale riuscito.",
    comfyCloudTestConn: "Verifica connessione",
    comfyCloudTesting: "Verifica…",
    comfyCloudConnected: "Connesso",
    comfyCloudGetKey: "Gestisci chiavi API Comfy Cloud",
    settingsTabLlm: "Assistente Prompt (LLM)",
    settingsUnsavedChanges: "Modifiche remote/backend non salvate",
    settingsLocalAutoSaved: "Le preferenze locali si applicano subito",
    settingsStatusConfigured: "Configurato",
    settingsStatusKeyMissing: "API key richiesta",
    batchConfirmSection: "Conferma sicurezza lotti",
    appUpdatesSection: "Applicazione",
    runpodConcurrencySection: "Concorrenza job e worker RunPod",
    runpodHealthReady: "Pronto",
    runpodHealthInit: "Cold start",
    runpodHealthThrottled: "Limitato",
    runpodHealthOffline: "Offline",
    runpodHealthOnline: "Online",
    runpodPodStart: "Avvia",
    runpodPodStop: "Ferma",
    runpodPodRestart: "Riavvia",
    runpodPodAutoStop: "Auto-stop",
    runpodPodClearAutoStop: "Rimuovi",
    runpodOpenComfyUi: "ComfyUI",
    runpodPodStoppedHint: "Avvia il Pod prima di selezionarlo.",
    runpodWorkersMinLabel: "Worker min",
    runpodWorkersMaxLabel: "Worker max",
    runpodIdleTimeoutLabel: "Idle timeout (s)",
    runpodExecTimeoutLabel: "Timeout esec. (s)",
    runpodScalerTypeLabel: "Tipo scaler",
    runpodScalerValueLabel: "Valore scaler",
    runpodApplyConfig: "Applica config",
    runpodApplyingConfig: "Applicazione...",
    runpodApplyConfigDone: "Configurazione Serverless aggiornata.",
    runpodPurgeQueue: "Svuota coda",
    runpodPurgeQueueConfirm: "Svuotare {0} job in coda?",
    runpodPurgeQueueDone: "Rimossi {0} job dalla coda.",
    runpodPresetEconomy: "Economico",
    runpodPresetInteractive: "Interattivo",
    runpodPresetBatch: "Batch Turbo",
    runpodPodControlTitle: "Controllo Pod",
    livePreviewTitle: "Anteprima Live",
    livePreviewDownload: "Scarica preliminare",
    livePreviewAbort: "Interrompi generazione",
    livePreviewEmpty: "In attesa del primo fotogramma...",
    modeRunpod: "RunPod Control Center",
    runpodCenterCompute: "Pod/Serverless",
    runpodCenterLogs: "Log",
    runpodCenterVolumes: "Archiviazione",
    runpodFreeVram: "Libera VRAM",
    runpodTerminatePod: "Termina",
    livePreviewToggleLabel: "Anteprima Live",
    livePreviewComfyCloudHint: "Anteprima Live — Su Comfy.org dipende dai frame o output intermedi dell'API remota (nessun video passo-passo)",
    livePreviewStudioTitle: "Anteprima Live",
    livePreviewStudioMode: "Modalità",
    livePreviewStudioSampler: "Sampler target",
    livePreviewStudioTaehv: "Modello TAEH",
    livePreviewStudioDefaultOn: "Attivo per default",
    stageQueued: "In coda",
    stageMedia: "Media",
    stageExecuting: "Esecuzione",
    stageDownload: "Download",
    runpodNewCompute: "+ Nuovo Pod / Serverless",
    runpodModalCreatePod: "Crea RunPod Pod",
    runpodModalCreateServerless: "Crea Endpoint Serverless",
    runpodModalCreatePopulate: "Popola Storage (Pod CPU auto-terminante)",
    runpodPresetPodGpu: "Pod GPU",
    runpodPresetPodCpu: "Pod CPU Manut.",
    runpodPresetPopulate: "Popola Storage",
    runpodPresetServerless: "Serverless Prod",
    runpodPresetsLabel: "Preset:",
    runpodNameLabel: "Nome",
    runpodDockerImageLabel: "Immagine Docker (Docker Hub)",
    runpodDockerCustomToggle: "Personalizzata",
    runpodDockerListToggle: "Usa lista Docker Hub",
    runpodDockerLoading: "Caricamento tag...",
    runpodVolumeSection: "Network Volume (Storage)",
    runpodNewVolumeBtn: "Nuovo Volume",
    runpodNoVolumeOption: "Nessun Network Volume (effimero)",
    runpodVolumeNamePlaceholder: "Nome volume",
    runpodVolumeMinGbError: "La dimensione minima di un volume RunPod è 10 GB.",
    runpodDatacenterLabel: "Data Center",
    runpodDatacenterGpuAvail: "Disponibilità GPU in {0}",
    runpodDatacenterCpuAvail: "Disponibilità CPU in {0}",
    runpodNoCpuTag: "Senza CPU",
    runpodDcNoCpuWarning: "Nessuna istanza CPU disponibile al momento in {0}. Il popolamento iniziale dei modelli richiederà un Pod GPU di fallback (auto-terminato al termine).",
    runpodDcNoCpuCheapestGpu: "GPU più economica disponibile: {0} (${1}/h · ~${2} / ~{3} min)",
    runpodPopulateGpuFallbackWarn: "Nessuna CPU disponibile in {0} — uso GPU di fallback (${1}/h · ~${2} / ~{3} min). L'auto-terminazione è attiva per evitare costi inattivi.",
    runpodPopulateGpuCostWarn: "Modalità GPU selezionata (${0}/h · ~${1} / ~{2} min). La CPU è più economica se disponibile; mantieni attiva l'auto-terminazione.",
    runpodPopulateNoGpuAvail: "Nessuna GPU disponibile in questo datacenter per popolare il volume.",
    runpodFinBalanceLabel: "Saldo",
    runpodFinBurnLabel: "Costo attuale",
    runpodFinRunwayLabel: "Durata stimata",
    runpodFinRunwayWarn: "Saldo basso: termina in {0}",
    runpodFinRunwayCrit: "Saldo critico: termina in {0}",
    runpodFinStorageOnly: "solo storage: {0}",
    runpodFinTopUpBtn: "Ricarica",
    runpodFinDaysShort: "g",
    runpodFinOverYear: "> 1 anno",
    runpodServerlessVolumeRequired: "Gli endpoint Serverless richiedono un Network Volume o Global Volume pre-popolato per evitare il download dei modelli a ogni avvio a freddo.",
    runpodCreateVolumeNowBtn: "Crea Volume ora",
    runpodEphemeralBadge: "Effimero",
    runpodEphemeralPodWarn: "Pod effimero: i modelli (~{0} GB) verranno scaricati al primo avvio usando questa GPU (~{1} min · ~${2}) con VOLUME_READ_ONLY=false ed eliminati alla terminazione del Pod.",
    runpodEphemeralProfileRequired: "Seleziona almeno un profilo MODEL_PROFILES per un Pod effimero.",
    runpodPodAddModelsBtn: "Modelli",
    runpodPodDownloadModelsBtn: "Scarica sul Pod",
    podPreparingBanner: "Il Pod selezionato è ancora in preparazione ({0}) — l'invio di workflow è temporaneamente non disponibile finché non è pronto.",
    podUnavailableTooltip: "Pod non disponibile: in attesa del completamento dell'avvio / caricamento modelli",
    openRunpodControlCenterBtn: "Apri Control Center",
    settingsNavRunpodControl: "RunPod Control Center",
    noRunpodEndpointBanner: "No RunPod Pod or Serverless endpoint configured — create or select one in RunPod Control Center to submit workflows.",
    noRunpodEndpointTooltip: "Configure or select a RunPod Pod/Serverless endpoint to execute workflows",
    podOfflineBanner: "The selected Pod is offline or terminated — select or create another Pod/Serverless in RunPod Control Center.",
    podFailedBanner: "ComfyUI failed to start on the selected Pod — check Logs or restart the Pod in RunPod Control Center.",
    runpodHighPerfBadge: "Alta velocità",
    runpodVolumeEstMonthly: "~${0}/mese (${1}/GB)",
    runpodVolumeTypeRegional: "Network Volume (Regionale)",
    runpodVolumeTypeGlobal: "Global Volume",
    runpodGlobalVolumesTitle: "Global Volumes",
    runpodGlobalVolumeHint: "Accessibile tra regioni, scala automaticamente senza limite fisso di GB.",
    runpodGlobalVolumeNamePlaceholder: "Nome volume globale",
    runpodGlobalVolumeEmpty: "Nessun volume globale trovato.",
    runpodVolumeExtendBtn: "Estendi / Rinomina",
    runpodVolumeRenameBtn: "Rinomina",
    runpodVolumeDeleteBtn: "Elimina",
    runpodVolumeInUseBadge: "In uso ({0})",
    runpodVolumeExtendIrreversible: "Attenzione: la dimensione può solo aumentare e non può essere ridotta in seguito.",
    runpodVolumeExtendPrompt: "La nuova dimensione deve essere >= {0} GB e <= 4096 GB.",
    runpodVolumeDeleteConfirm: "Digita \"{0}\" per eliminare definitivamente questo volume e tutti i suoi dati:",
    runpodVolumeInUseWarning: "Questo volume è collegato a: {0}. Scollegali o terminali prima.",
    runpodVolumeSaveBtn: "Salva",
    runpodDeleteServerlessConfirm: "Digita \"{0}\" per eliminare definitivamente questo endpoint Serverless:",
    runpodHardwareLabel: "Hardware",
    runpodAvailInRegion: "Disponibilità in {0}",
    runpodAvailGlobal: "Disponibilità globale",
    runpodLoadingHardware: "Controllo disponibilità...",
    runpodUnavailable: "Non disponibile",
    runpodOutOfCapacity: "Capacità esaurita",
    runpodGenLatest: "Ultima generazione",
    runpodGenPrevious: "Generazione precedente",
    runpodGenAll: "Tutte",
    runpodWorkerPriority: "Priorità worker",
    runpodPriorityAvailability: "Disponibilità",
    runpodPriorityLeastVram: "Meno VRAM",
    runpodPriorityMostVram: "Più VRAM",
    runpodPriorityLowestCost: "Costo minore",
    runpodReadOnlyLabel: "VOLUME_READ_ONLY=true (consigliato per GPU; deseleziona per manutenzione)",
    runpodAutoPopulateLabel: "Scarica automaticamente i modelli all'avvio (VOLUME_AUTOPOPULATE=true)",
    runpodAutoTerminateLabel: "Termina automaticamente il Pod CPU al termine del download",
    runpodShowPorts: "Porte",
    runpodHidePorts: "Nascondi porte",
    runpodExposedPorts: "Porte esposte",
    runpodEnableFlashboot: "Abilita FlashBoot",
    runpodProfilesSection: "MODEL_PROFILES",
    runpodProfilesServerlessHint: "Profili attesi sul volume (Serverless non scarica automaticamente a freddo).",
    runpodProfilesPodHint: "Per popolare un volume vuoto a basso costo (~$0.06/h), usa il preset Popola Storage.",
    runpodProfilesPopulateHint: "Avvia un Pod CPU economico, scarica i modelli mancanti e si termina automaticamente al termine.",
    runpodEstimatedLabel: "Stimato:",
    runpodExceedsVolume: "(supera il volume!)",
    runpodCreateAction: "Crea",
    runpodCreatingAction: "Creazione...",
    runpodStartPopulateAction: "Avvia e Monitora",
    runpodPopulateVolumeBtn: "Popola (CPU)",
    runpodPopulateMonitorTitle: "Monitor Popolamento Storage",
    runpodPopulateCancelBtn: "Annulla e Termina",
    runpodImageRequiredError: "Seleziona o inserisci un'immagine Docker.",
    runpodVolumeRequiredPopulateError: "Seleziona un Network Volume da popolare.",
    runpodMaintOptionsTitle: "Opzioni di manutenzione (update-models.sh)",
    runpodLogsTargetLabel: "Destinazione",
    runpodLogsWorkerLabel: "Worker",
    runpodLogsNoWorkers: "Nessun worker attivo al momento — i log appaiono mentre un worker è in esecuzione.",
    runpodLogsNoTarget: "Seleziona un Pod o un endpoint Serverless per ispezionare i log.",
    runpodLogsFilterPlaceholder: "Filtra log...",
    runpodLogsAutoScroll: "Auto-scroll",
    runpodLogsRefresh: "Aggiorna",
    runpodLogsClear: "Pulisci",
    runpodLogsCopy: "Copia",
    runpodLogsDownload: "Scarica",
    runpodLogsStopStream: "Ferma stream",
    runpodLogsEmpty: "Nessun log caricato.",
    runpodLogsOpenBtn: "Log",
    runpodNewPod: "+ Nuovo Pod",
    runpodNewServerless: "+ Nuovo Serverless",
    runpodCpuMaintPod: "Crea Pod manutenzione CPU",
    runpodLiveStream: "Stream live",
    runpodUpdateModels: "Aggiorna modelli",
    runpodModeServerless: "Serverless",
    runpodModePod: "Pod (coda sequenziale)",
    runpodRemoteWorkersLabel: "Max worker remoti",
    runpodRemoteWorkersBadge: "Max {0} worker",
    runpodCheckEndpoint: "Aggiorna da RunPod",
    runpodMatchRemote: "Allinea a RunPod ({0})",
    runpodSetToOne: "Imposta a 1",
    runpodPodConcurrencyHint: "I Pod eseguono ComfyUI in sequenza (1 job alla volta). Tenere la concorrenza locale a 1 evita lunghe attese in coda.",
    runpodAboveRemoteHint: "La concorrenza locale ({0}) supera il limite attuale dei worker ({1}). I job extra attenderanno in coda su RunPod finché non aumenti i worker sotto.",
    runpodHighConcurrencyHint: "Una concorrenza elevata può avviare più worker GPU contemporaneamente, aumentando i costi di cold-start e utilizzo.",
    runpodRemoteScaleTitle: "Aggiorna max worker Serverless su RunPod",
    runpodRemoteScaleHint: "Aggiorna direttamente workers.max sull'endpoint Serverless RunPod (1–50). Influisce su tutti i client collegati.",
    runpodSyncLocalCheckbox: "Imposta anche i job concorrenti locali di IVIai Studio su questo valore",
    runpodApplyRemoteWorkers: "Applica su RunPod",
    runpodApplyingRemoteWorkers: "Aggiornamento…",
    runpodApplyRemoteConfirm: "Aggiornare l'endpoint RunPod Serverless '{0}' fino a {1} worker concorrenti? Modifica la configurazione remota su RunPod e può aumentare i costi GPU nei lotti.",
    runpodApplyRemoteDone: "Endpoint RunPod Serverless aggiornato a max {0} worker.",
    dataDirSection: "Cartella archiviazione dati",
    dataDirActive: "Cartella attiva",
    dataDirInputLabel: "Percorso cartella",
    dataDirPlaceholder: "Lascia vuoto o clicca Sfoglia per scegliere una cartella",
    dataDirBrowse: "Sfoglia…",
    dataDirApply: "Applica",
    dataDirApplying: "Applicazione…",
    dataDirResetDefault: "Ripristina predefinita",
    dataDirCopySettings: "Copia le impostazioni attuali se la cartella di destinazione è vuota",
    dataDirCopySettingsHint: "Un settings.json già presente nella destinazione non viene mai sovrascritto.",
    dataDirChangedNotice: "Cartella dati aggiornata immediatamente.",
    dataDirSourceDefault: "Predefinita",
    dataDirSourceCustom: "Personalizzata",
    dataDirSourceCli: "CLI --data-dir",
    dataDirSourceEnv: "Ambiente",
    dataDirSourceFallback: "Fallback",
    dataDirCliHint: "Sessione avviata con --data-dir. Applicando una nuova cartella qui si aggiorna subito la sessione e si salva nella configurazione.",
    dataDirFallbackBanner: "La cartella dati configurata '{0}' non è disponibile — fallback attivo su '{1}'.",
    dataDirFallbackReason: "Motivo: {0}",
    dataDirOpenSettings: "Apri impostazioni",
    storageCleanupButton: "Pulisci dati generati…",
    storageCleanupTitle: "Pulisci dati generati e azzera cronologia",
    storageCleanupWarning: "Azione irreversibile: tutti i media generati, gli input caricati, le miniature, la cronologia di job e prompt e le bozze salvate in questa cartella verranno eliminati definitivamente senza possibilità di recupero.",
    storageCleanupBaseDir: "Cartella base interessata",
    storageCleanupLoading: "Calcolo file e dimensioni…",
    storageCleanupOutputs: "Output (immagini, video, audio)",
    storageCleanupUploads: "Media di input caricati",
    storageCleanupThumbs: "Cache miniature",
    storageCleanupDatabase: "Database generazioni e prompt (jobs.db)",
    storageCleanupDatabaseDetail: "{0} job, {1} lotti",
    storageCleanupSettings: "Impostazioni salvate (settings.json — token API, S3, LLM)",
    storageCleanupTotal: "Totale da eliminare definitivamente",
    storageCleanupPreservedHint: "Workflow e wildcard sincronizzati vengono mantenuti. Anche le bozze del modulo nel browser (localStorage) saranno azzerate.",
    storageCleanupKeepSettings: "Mantieni API Token, S3, LLM e altre impostazioni",
    storageCleanupKeepSettingsHint: "Deseleziona per azzerare anche credenziali e impostazioni in settings.json.",
    storageCleanupActiveBlocked: "Impossibile pulire mentre ci sono job o lotti attivi. Attendi il completamento o annullali.",
    storageCleanupConfirmLabel: "Scrivi YES (maiuscolo) per confermare l'eliminazione definitiva:",
    storageCleanupConfirmPlaceholder: "YES",
    storageCleanupConfirmButton: "Elimina definitivamente",
    storageCleanupRunning: "Eliminazione…",
    storageCleanupDone: "Eliminati {0} file ({1}) e database generazioni azzerato.",
    storageCleanupSkipped: "Impossibile rimuovere {0} file (forse in uso).",
    storageCleanupFilesCount: "{0} file",
    updateAvailable: "IVIai Studio v{0} disponibile",
    updateIgnoreVersion: "Ignora questa versione",
    updateIgnoredNotice: "Versione v{0} ignorata. Puoi riprendere l'aggiornamento in qualsiasi momento in Impostazioni → Applicazione.",
    updateDismissedNotice: "Avviso chiuso per questa sessione. Puoi aggiornare in qualsiasi momento in Impostazioni → Applicazione.",
    updateWhatsNew: "Novità",
    updateInstallNow: "Aggiorna ora",
    updateManualDownload: "Download manuale",
    updateDownloading: "Download aggiornamento...",
    updateVerifying: "Verifica SHA-256...",
    updateRestarting: "Riavvio di IVIai Studio...",
    updateActiveJobsWarning: "Ci sono job o render attivi. Aggiornare ora interromperà i processi locali e riavvierà l'app.",
    updateAutoCheckLabel: "Controlla aggiornamenti automaticamente all'avvio",
    updateAutoCheckDesc: "Controlla una volta all'apertura di IVIai Studio e mostra un banner discreto se è disponibile una nuova versione.",
    updateLater: "Più tardi",
    updateNoNotes: "Nessuna nota di rilascio disponibile per questa versione.",
    updateDownload: "Scarica",
    updateDetails: "Novità",
    updateCheck: "Controlla aggiornamenti",
    updateUpToDate: "v{0} — aggiornato",
    updateNoReleases: "v{0} — nessuna release pubblicata",
    updateFailed: "Controllo aggiornamenti fallito",

    promptPlaceholder: "Prompt — scrivi __ per le wildcard (es. __pmp/act*__)",
    browseOptions: "Sfoglia opzioni",
    typePlaceholder: "Scrivi…",
    send: "Invia",

    backendUrl: "URL backend",
    backendUrlHint: "Lascia vuoto = stessa origine (GUI servita dal backend)",
    chatModel: "Modello chat",
    backendGguf: "GGUF (locale)",
    backendHf: "HF Transformers",
    model: "Modello",
    maxTokens: "Max tokens",
    temperature: "Temperature",
    enableThinking: "Abilita thinking",
    noWorkflowSelected: "Nessun workflow selezionato",
    welcomeTitle: "Ciao, sono IVIai Studio",
    welcomeBody: "Seleziona un workflow e scrivimi in italiano. Posso modificare parametri e avviare l'esecuzione su ComfyUI.",
    userInitial: "U",
    assistantInitial: "Q",
    thinking: "Pensiero",
    placeholder: "Es: imposta 25 step e avvia il workflow...",
    addImage: "Aggiungi immagine",
    output: "Output",
    thinkingStatus: "Qwen sta pensando…",
    errorPrefix: "Errore: {0}",

    modeWorkflows: "Workflow",
    modeOutputs: "Output",
    expandToLibrary: "Espandi in Libreria",
    collapseToCompact: "Pannello compatto",
    chatEmptyHint: "Chiedi aiuto per scrivere il prompt — la risposta può essere inserita nel campo Prompt.",
    chatUseAsPrompt: "Usa come prompt",
    expandHistory: "Espandi Cronologia",
    selectJobHint: "Seleziona un job dalla lista per vedere anteprima e parametri di generazione.",
    copyPrompt: "Copia prompt",
    copyError: "Copia errore",
    librarySearchPlaceholder: "Cerca prompt, metadati, parametri, workflow… (/)",
    libraryFavorites: "Preferiti",
    libraryAllMedia: "Tutti i media",
    libraryWorkflowsFilter: "Workflow",
    libraryUnlinkedOutputs: "Esterni / Altro",
    librarySubfoldersFilter: "Cartelle",
    libraryRootFolder: "Principale",
    libraryDateFilter: "Periodo",
    libraryDateAll: "Tutti",
    libraryDateToday: "Oggi",
    libraryDate7d: "7g",
    libraryDate30d: "30g",
    librarySortNewest: "Più recenti",
    librarySortOldest: "Meno recenti",
    librarySortLargest: "Più grandi",
    librarySortName: "Nome A–Z",
    librarySortFavorites: "Preferiti prima",
    libraryReindex: "Sincronizza cartella",
    libraryReindexing: "Sincronizzazione…",
    libraryReindexDone: "Sincronizzato ({0} file, +{1} nuovi)",
    libraryClearFilters: "Cancella filtri",
    libraryNoResults: "Nessun output corrisponde alla ricerca o ai filtri.",
    libraryStorageUsage: "{0} file · {1}",
    librarySelectHint: "Seleziona un'immagine, un video o un audio per vedere prompt e metadati.",
    libraryInspectorToggle: "Mostra/nascondi dettagli",
    libraryFavoriteAdd: "Aggiungi ai preferiti (F)",
    libraryFavoriteRemove: "Rimuovi dai preferiti (F)",
    libraryBatchFavorite: "Preferito",
    libraryBatchUnfavorite: "Togli preferito",
    libraryDeleteFavoritesConfirm: "Attenzione: {0} elementi selezionati sono tra i Preferiti. Eliminare definitivamente?",
    libraryOpenFullscreen: "Apri a schermo intero",

    libraryCollections: "Collezioni",
    libraryNewCollection: "Nuova collezione",
    libraryCollectionNamePlaceholder: "Nome collezione…",
    libraryRenameCollection: "Rinomina collezione",
    libraryDeleteCollectionConfirm: "Eliminare la collezione '{0}'? I file su disco non verranno eliminati.",
    libraryNoCollections: "Nessuna collezione",
    libraryAddToCollection: "Aggiungi a collezione",
    libraryRemoveFromCollection: "Rimuovi dalla collezione",
    libraryTags: "Tag",
    libraryAddTag: "Aggiungi tag",
    libraryAddTagPlaceholder: "+ Aggiungi tag…",
    libraryBatchAddTag: "Tag",
    libraryNotes: "Note",
    libraryNotesPlaceholder: "Aggiungi note personali (ricercabili)…",
    libraryNotesSaved: "Salvato",
    libraryLayoutGrid: "Griglia uniforme",
    libraryLayoutMasonry: "Layout Masonry",
    libraryDensitySmall: "Compatto",
    libraryDensityMedium: "Medio",
    libraryDensityLarge: "Grande",
    libraryGroupByDate: "Raggruppa per data",
    libraryHoverPreview: "Anteprima video al passaggio",
    libraryDateGroupToday: "Oggi",
    libraryDateGroupYesterday: "Ieri",
    libraryDateGroupThisWeek: "Questa settimana",
    libraryDateGroupThisMonth: "Questo mese",
    lightboxZoomIn: "Ingrandisci (+)",
    lightboxZoomOut: "Riduci (-)",
    lightboxZoomReset: "Ripristina zoom (0)",
    lightboxPrevFrame: "Fotogramma precedente (,)",
    lightboxNextFrame: "Fotogramma successivo (.)",
    lightboxLoop: "Ripeti (L)",
    lightboxSpeed: "Velocità",

    libraryBatchEdit: "Modifica in blocco",
    libraryBatchTitle: "Modifica in blocco ({0})",
    libraryBatchSummary: "{0} selezionati · {1} · {2} pref.",
    libraryBatchTagsApplyAll: "Applica a tutti",
    libraryBatchTagsRemoveAll: "Rimuovi da tutti",
    libraryBatchNotesCount: "{0}/{1} hanno già note",
    libraryBatchNotesAppend: "Aggiungi",
    libraryBatchNotesReplace: "Sostituisci",
    libraryBatchNotesClear: "Cancella note",
    libraryBatchNotesClearConfirm: "Cancellare le note personali da tutti i {0} elementi selezionati?",
    libraryBatchNotesReplaceWarn: "La modalità Sostituisci sovrascriverà le note esistenti su {0} elementi.",
    libraryBatchApplyNotes: "Applica note",
    libraryBatchCreateAndAdd: "Nuova collezione e aggiungi…",
    libraryBatchApplied: "Applicato",

    libraryDateCustom: "Personalizzato",
    libraryDateFrom: "Da",
    libraryDateTo: "A",
    libraryTimelineCalendar: "Calendario",
    libraryTimelineAllDates: "Tutte le date",
    libraryTimelineNoDates: "Nessun elemento con data",
    libraryTimelineFilterMonth: "Filtra intero mese",
    libraryTimelineModeDay: "Giorno",
    libraryTimelineModeRange: "Intervallo",
    libraryTimelineRangeHint: "Clicca giorno iniziale, poi finale",
    libraryTimelinePrevMonth: "Mese attivo precedente",
    libraryTimelineNextMonth: "Mese attivo successivo",
    libraryGroupIsolate: "Filtra questo periodo",
    libraryGroupSelect: "Seleziona gruppo",
    libraryGroupDeselect: "Deseleziona gruppo",
    librarySearchDateHint: "Supporta date:AAAA-MM, date:AAAA-MM-GG, after:, before:",

    libraryCompare: "Confronta (A/B)",
    compareTitle: "Confronto A / B",
    compareSideBySide: "Affiancati",
    compareSplitSlider: "Cursore diviso",
    compareSwap: "Scambia A ↔ B (S)",
    compareOnlyDiffs: "Mostra solo differenze",
    compareMetadataDiff: "Diff metadati e parametri",
    compareNoDiffs: "Nessuna differenza nei metadati tra A e B.",
    compareField: "Campo",
    comparePlaySync: "Riproduci sincronizzati (Spazio)",
    comparePauseSync: "Pausa (Spazio)",
    compareRestartSync: "Riavvia entrambi",
    compareFileSize: "Dimensione",
    compareCreated: "Creato",
    compareWorkflow: "Workflow",
    compareElapsed: "Durata",
    compareCost: "Costo",
    comparePrompt: "Prompt",
    compareExpandedPrompt: "Prompt espanso",
    libraryShowInFolder: "Mostra nella cartella",
    libraryOpenOutputsFolder: "Apri cartella output",
    libraryRename: "Rinomina file",
    libraryRenamePlaceholder: "Nuovo nome file…",
    libraryRenameError: "Impossibile rinominare il file.",
    libraryExport: "Esporta…",
    exportTitle: "Esporta media in una cartella",
    exportScope: "Elementi da esportare",
    exportScopeSelected: "Selezionati ({0})",
    exportScopeFavorites: "Tutti i Preferiti ({0})",
    exportScopeCollection: "Collezione",
    exportDestLabel: "Cartella di destinazione",
    exportDestPlaceholder: "Scegli o inserisci il percorso di destinazione…",
    exportBrowse: "Sfoglia…",
    exportIncludeMeta: "Copia anche i file .meta.json",
    exportConflictLabel: "Se il file esiste già",
    exportConflictSkip: "Salta esistenti",
    exportConflictRename: "Rinomina (_1, _2)",
    exportStart: "Esporta file",
    exportRunning: "Esportazione…",
    exportDone: "Esportati {0} file ({1}){2}.",
    exportOpenDest: "Apri cartella",
    storageCleanupPreserveFavorites: "Conserva i Preferiti ({0} elementi · {1})",
    storageCleanupPreserveFavoritesHint: "Mantiene i file preferiti, i relativi tag/note/collezioni e la cronologia job collegata, eliminando tutto il resto.",
    storageCleanupFavoritesBadge: "{0} preferiti protetti ({1})",
    storageCleanupPreservedDone: " {0} preferiti conservati.",
    libraryCleanupPreset: "Pulizia: non pref. +30g",
    libraryExcludeFavoritesChip: "Solo non preferiti",

    modeEditor: "Editor video",
    modeStudio: "Workflow Studio",
    studioEditMeta: "Modifica in Studio (.meta)",
    studioCloneToCustom: "Clona in Custom",
    studioTabCustom: "Custom",
    studioTabClone: "Clona RunPod",
    studioTabComfy: "Comfy.org",
    studioTabImport: "Importa JSON",
    studioSave: "Salva",
    studioSaveAndRun: "Salva e Apri",
    studioSync: "Aggiorna da Comfy.org",
    studioDelete: "Elimina",
    studioDeleteRemoteConfirm: "Elimina anche il workflow remoto su Comfy.org",
    studioNodesTitle: "Nodi del Grafo",
    studioParamsTitle: "Modulo e Parametri (.meta)",
    studioPreviewTitle: "Anteprima Live",
    studioJsonMode: "JSON",
    studioVisualMode: "Visuale",
    studioNoSelection: "Seleziona un workflow custom, clona un workflow RunPod, scarica da Comfy.org o importa un JSON API.",
    studioDownloadAndEdit: "Scarica e Modifica",
    studioImportedBadge: "Importato",
    studioDropJsonHint: "Trascina qui un file JSON API di ComfyUI o clicca per sfogliare",
    studioWidgetLabel: "Controllo Visivo",
    studioRoleLabel: "Ruolo",
    studioRoleNone: "Nessuno (campo semplice)",
    studioRolePrimaryPrompt: "Prompt principale",
    studioRolePromptModifier: "Modificatore del prompt",
    studioRoleRandomSeed: "Seed casuale (-1)",
    studioRoleEnhancerToggle: "Interruttore enhancer",
    studioRoleBypassToggle: "Interruttore bypass",
    studioRoleMediaImage: "Input immagine",
    studioRoleMediaVideo: "Input video",
    studioRoleMediaAudio: "Input audio",
    studioRoleResolutionSplit: "Divisione risoluzione",
    studioTargetReadonly: "Target (sola lettura)",
    studioChangeBinding: "Cambia collegamento…",
    studioKeyDuplicate: "Questa chiave è già usata da un altro campo.",
    studioKeyIdLabel: "Chiave (ID univoco)",
    studioSectionLabel: "Sezione",
    studioSetPrimaryPrompt: "Imposta come Prompt principale",
    studioPrimaryPromptBadge: "Prompt Principale",
    studioSearchOptionsPlaceholder: "Cerca opzioni…",
    studioWildcardPrefix: "Prefisso wildcard",
    studioMaxImages: "Max immagini",
    studioImageTargets: "Slot immagine di destinazione (ordinati)",
    studioAddImageTarget: "+ Aggiungi target LoadImage…",
    studioAutoBindImages: "Associa LoadImage connessi",
    studioConsolidateImages: "Consolida in 1 campo multi-immagine",
    studioUnusedNode: "inutilizzato",
    studioSlotLabel: "Slot",
    studioUnsavedBadge: "Non salvato",
    studioRevert: "Ripristina",
    studioRevertTitle: "Ripristinare le modifiche non salvate?",
    studioRevertDesc: "Tutte le modifiche non salvate a questo workflow verranno scartate e ripristinate all'ultimo stato salvato.",
    studioRevertConfirm: "Ripristina modifiche",
    studioUnsavedLeaveTitle: "Modifiche non salvate",
    studioUnsavedLeaveDesc: "Hai modifiche non salvate in questo workflow. Cosa vuoi fare?",
    studioSaveAndContinue: "Salva modifiche",
    studioDiscardChanges: "Scarta modifiche",
    studioKeepEditing: "Continua a modificare",
    studioUndo: "Annulla",
    studioRedo: "Ripeti",
    studioRecoveryFound: "Bozza non salvata trovata alle",
    studioRecoveryRestore: "Ripristina",
    studioRecoveryDismiss: "Ignora",
    studioParentToggle: "Toggle padre (opzionale)",
    studioAdvancedParam: "Avanzate (key / target / cast / splits)",
    studioPrependPrompt: "Anteponi al prompt principale",
    studioCastType: "Converti valore",
    studioSplits: "Dividi WxH nei target (separati da virgola)",
    studioAddParam: "+ Aggiungi parametro",
    studioAddPromptModifier: "Modificatore Prompt (Stile / Camera)",
    studioAddResolutionSplit: "Selettore Risoluzione (split WxH)",
    studioAddCustomParam: "Parametro Personalizzato",
    studioBypassGroups: "Gruppi Bypass (toggle opzionali)",
    studioAddBypassGroup: "Aggiungi gruppo",
    studioCreateBypassToggle: "Aggiungi toggle",
    studioMoreWorkflowMeta: "Altre impostazioni (tag, ordine, endpoint)",
    studioDragToReorder: "Trascina per riordinare",
    studioStandardKeys: "Chiavi standard",
    studioValidate: "Valida",
    studioValidationPassed: "Workflow valido — nessun problema trovato",
    studioValidationErrors: "errori",
    studioValidationWarnings: "avvisi",
    studioValidationInfos: "suggerimenti",
    studioAutoFix: "Correggi",
    studioAutoFixAll: "Correggi tutto",
    studioJumpToCard: "Vai al campo",
    studioSaveAnyway: "Salva comunque",
    studioReviewIssues: "Rivedi e correggi",
    studioSaveValidationTitle: "Problemi trovati prima del salvataggio",
    studioSeedRandomHint: "Usa -1 per un seed casuale a ogni esecuzione",
    editorTitle: "Editor Video",
    editorSources: "Clip selezionate",
    editorAddFromOutputs: "Aggiungi da Output",
    editorAddAllFull: "Aggiungi tutto alla timeline",
    editorEmptyTitle: "Nessun video nell'editor",
    editorEmptyHint: "Seleziona uno o più video in Output (selezione multipla o ispettore) per tagliarli e unirli qui.",
    editorGoToOutputs: "Sfoglia Output",
    editorTrimIn: "Inizio",
    editorTrimOut: "Fine",
    editorSetIn: "Imposta Inizio (I)",
    editorSetOut: "Imposta Fine (O)",
    editorResetTrim: "Ripristina taglio",
    editorPlaySelection: "Loop selezione",
    editorStepBack: "Indietro 1 fotogramma (←)",
    editorStepForward: "Avanti 1 fotogramma (→)",
    editorSelectedDuration: "Selezione",
    editorAddCutToTimeline: "Aggiungi taglio alla timeline",
    editorAddFullToTimeline: "Aggiungi intero",
    editorUpdateSegment: "Aggiorna segmento",
    editorCancelEditSegment: "Annulla modifica",
    editorMuteSegment: "Silenzia audio",
    editorTimelineTitle: "Sequenza di unione",
    editorTimelineEmpty: "Guarda l'anteprima sopra, imposta Inizio / Fine (opzionale) e aggiungi i segmenti.",
    editorTimelineTotal: "{0} segmento/i · Totale {1}",
    editorClearTimeline: "Svuota sequenza",
    editorExportTitle: "Esporta Video",
    editorFilename: "Nome file di output",
    editorSaveToOutputs: "Salva nella libreria Output",
    editorSubfolder: "Sottocartella Output",
    editorDownloadFile: "Scarica file dal browser/app",
    editorDestinationRequired: "Attiva 'Salva in Output' o 'Scarica' per esportare.",
    editorModeLabel: "Modalità di elaborazione",
    editorModeReencode: "Normalizzato (preciso al frame)",
    editorModeCopy: "Copia diretta veloce (se compatibile)",
    editorFormatLabel: "Formato",
    editorQualityLabel: "Qualità",
    editorQualityHigh: "Alta",
    editorQualityBalanced: "Bilanciata",
    editorQualityCompact: "Compatta",
    editorResolutionLabel: "Risoluzione",
    editorResolutionAuto: "Auto (massima)",
    editorResolutionFirst: "Come la prima clip",
    editorFitLabel: "Adattamento proporzioni",
    editorFitContain: "Adatta (bande nere)",
    editorFitCover: "Riempi (ritaglio centrale)",
    editorIncludeAudio: "Includi tracce audio",
    editorExportBtn: "Elabora ed Esporta",
    editorRendering: "Elaborazione…",
    editorRenderDone: "Video elaborato con successo!",
    editorRenderCancelled: "Elaborazione annullata.",
    editorOpenInOutputs: "Vedi in Output",
    editorExportToFolder: "Esporta in cartella…",
    editorRevealFile: "Mostra nella cartella",
    editorDuplicateSegment: "Duplica segmento",
    editorMoveLeft: "Sposta prima",
    editorMoveRight: "Sposta dopo",
    editorRemoveSource: "Rimuovi dalle sorgenti",
    editorNoAudioTrack: "Senza audio",
    libraryEditVideos: "Taglia / Unisci ({0})",
    libraryEditVideo: "Taglia / Modifica video",
    libraryEditVideosTooltip: "Apri i video selezionati nell'Editor Video",
    editorModeTrimClip: "Taglia Clip",
    editorModeSequencePreview: "Anteprima Montaggio",
    editorPreviewSequenceBtn: "Anteprima Sequenza",
    editorSequenceSegmentCounter: "Segmento {0} / {1}",
    editorSequenceLoop: "Loop sequenza",
    editorSequenceRestart: "Ricomincia",
    editorSequencePrev: "Segmento precedente",
    editorSequenceNext: "Segmento successivo",
    editorDragToReorder: "Trascina per riordinare",
    editorEditSegmentCut: "Modifica taglio",
    editorSaveProject: "Salva Progetto",
    editorSaveProjectTitle: "Salva progetto Editor Video",
    editorProjectNamePlaceholder: "Nome progetto…",
    editorProjectSaved: "Progetto salvato",
    editorOpenProject: "Apri Progetto",
    editorExportProjectFile: "Esporta .iviaiproj.json",
    editorImportProjectFile: "Importa .iviaiproj.json",
    editorAutosaveBanner: "È disponibile una sessione salvata automaticamente ({0} segmento/i · {1}).",
    editorAutosaveRestored: "Ripristina salvataggio automatico",
    editorAutosaveSavedAt: "Salvato auto",
    editorProjectsTabDrafts: "Bozze salvate ({0})",
    editorProjectsTabOutputs: "Video esportati (.iviaiproj.json) ({0})",
    editorProjectsEmptyDrafts: "Nessuna bozza salvata.",
    editorProjectsEmptyOutputs: "Nessun video esportato con file .iviaiproj.json trovato.",
    editorProjectsAutosaveLabel: "Ultimo salvataggio automatico",
    editorProjectsMissingBadge: "{0} clip mancante/i",
    editorProjectsMissingWarning: "Alcune clip originali di questo progetto non sono più in Output e sono state saltate: {0}",
    editorRestoreFromMeta: "Ripristina progetto nell'Editor",
    editorDownloadProjectFile: "Scarica .iviaiproj.json",
    editorProjectFileSavedHint: "File progetto salvato: {0}",
    editorConfirmRestoreTitle: "L'Editor ha già un progetto aperto",
    editorConfirmRestoreBody: "Caricare '{0}' ({1} segmento/i · {2}) sostituendo il progetto attuale o accodandolo alla sequenza?",
    editorConfirmReplace: "Sostituisci progetto attuale",
    editorConfirmAppend: "Accoda alla sequenza",
    editorProjectDeleteConfirm: "Eliminare il progetto salvato '{0}'?",
    editorImportInvalidFile: "Impossibile importare il file: .iviaiproj.json non valido.",
    editorUndo: "Annulla (Ctrl+Z)",
    editorRedo: "Ripeti (Ctrl+Y)",
    editorSegmentEffectsTitle: "Effetti Segmento #{0}",
    editorEffectsBtn: "Velocità, Direzione & Audio",
    editorResetEffects: "Ripristina effetti",
    editorSpeedLabel: "Velocità",
    editorDirectionLabel: "Direzione",
    editorDirNormal: "Normale",
    editorDirReverse: "Invertito",
    editorDirBoomerang: "Boomerang",
    editorReverseLimitHint: "Max {0}s per Invertito / Boomerang",
    editorVolumeLabel: "Volume",
    editorFadeInLabel: "Fade In",
    editorFadeOutLabel: "Fade Out",
    editorTransitionLabel: "Transizione",
    editorTransNone: "Taglio (Nessuna)",
    editorTransFade: "Crossfade",
    editorTransFadeBlack: "Dissolvenza Nero",
    editorTransWipeLeft: "Tendina Sinistra",
    editorTransWipeRight: "Tendina Destra",
    editorTransSlideLeft: "Scorri Sinistra",
    editorTransDissolve: "Dissolvi",
    editorTransitionDuration: "Durata",
    editorTransitionClamped: "Durata effettiva limitata a {0}s",
    editorApplyTransitionAll: "Applica a tutti i tagli",
    editorPreviewReverseNotice: "Invertito / Boomerang riprodotto in avanti nell'anteprima — applicato al render",
    editorPreviewVolBoostNotice: "Amplificazione volume >100% applicata al render",
    editorBadgeFade: "Fade",
    editorJumpLastFrame: "Vai all'ultimo fotogramma (Fine)",
    editorCaptureFrame: "Cattura Frame",
    editorCaptureSaveFrames: "Salva PNG in Output (frames/)",
    editorCaptureUseWorkflow: "Usa come Input nel Workflow",
    editorCaptureCopy: "Copia Frame negli Appunti",
    editorCaptureDownload: "Scarica PNG",
    editorFrameSavedToast: "Frame salvato in Output: {0}",
    editorFrameCopiedToast: "Frame copiato negli appunti",
    editorFrameCopyFailed: "Impossibile copiare il frame negli appunti",
    editorSplitAtPlayhead: "Dividi",
    editorSplitHint: "Dividi segmento al cursore attuale",
    editorSplitToast: "Diviso a {0}",
    editorUseVideoInWorkflow: "Usa nel Workflow",
    editorNoWorkflowInputSlot: "Il workflow attivo non ha uno slot di input compatibile per questo file.",
    editorWorkflowNoImageSlot: "Il workflow attivo non ha uno slot immagine",
    editorAddImageBtn: "Aggiungi Immagine",
    editorPickImageTitle: "Aggiungi Scheda Immagine da Output",
    editorNoImagesFound: "Nessuna immagine trovata in Output.",
    editorImageDurationLabel: "Durata Scheda (s)",
    editorAddImageToTimeline: "Aggiungi Immagine alla Sequenza",
    editorKenBurnsLabel: "Movimento (Ken Burns)",
    editorKbNone: "Statica",
    editorKbZoomIn: "Zoom Avanti",
    editorKbZoomOut: "Zoom Indietro",
    editorKbPanLeft: "Pan Sinistra",
    editorKbPanRight: "Pan Destra",
    editorTextOverlayLabel: "Testo / Sottotitolo",
    editorTextPlaceholder: "Inserisci testo o titolo…",
    editorTextTop: "Alto",
    editorTextCenter: "Centro",
    editorTextBottom: "Basso",
    editorTextSize: "Dim.",
    editorTextBoxOpacity: "Sfondo",
    editorTextClear: "Cancella testo",
    editorAudioTrackTitle: "Traccia Audio Esterna",
    editorAudioPickOutputs: "Scegli da Output",
    editorAudioUpload: "Carica Audio",
    editorAudioNoFiles: "Nessun file audio trovato in Output.",
    editorAudioDuckingLabel: "Audio Video",
    editorAudioOffsetLabel: "Ritardo (s)",
    editorAudioLoopLabel: "Loop audio",
    editorAudioDisabledGifHint: "L'audio esterno è disabilitato per GIF/WebP.",
    editorHwAccelLabel: "Encoder",
    editorHwAuto: "Auto (GPU se disponibile)",
    editorHwCpu: "CPU (libx264)",
    editorAnimatedNoAudioHint: "GIF e WebP sono immagini animate senza audio.",
    editorImageBadge: "IMG",
    ctxUseAudioInEditor: "Usa come Traccia Audio nell'Editor",
    editorAudioAddedToast: "Traccia audio impostata nell'Editor: {0}",

    librarySortLongest: "Più lunghi",
    librarySortShortest: "Più corti",
    cardInEditor: "Nell'Editor",
    cardAddToEditor: "Aggiungi all'Editor Video",
    cardAlreadyInEditor: "Già nell'Editor Video",
    cardEditableProject: "Progetto .iviaiproj.json modificabile",
    cardHasAudio: "Contiene audio",
    editorAddedToast: "Aggiunti {0} video all'Editor Video",
    editorOpenNow: "Apri Editor",
    ctxAddToEditor: "Aggiungi all'Editor Video",
    ctxOpenInEditor: "Apri nell'Editor Video",
    ctxCompareWithSelected: "Confronta A/B con selezionato",
    ctxCopyPrompt: "Copia prompt",
    ctxCopyExpandedPrompt: "Copia prompt espanso",
    ctxCopyParams: "Copia parametri (JSON)",
    ctxCopyPath: "Copia percorso file",
    ctxCopyImage: "Copia immagine",
    ctxPathCopied: "Percorso file copiato",
    ctxImageCopied: "Immagine copiata negli appunti",
    ctxFilterWorkflow: "Filtra per questo workflow",
    ctxFilterDay: "Filtra per questo giorno",
    ctxCollections: "Collezioni",
    ctxLoadingMeta: "Caricamento metadati…",
    ctxBatchHeader: "{0} elementi selezionati",
    ctxBatchAddToEditor: "Aggiungi {0} video all'Editor",
    ctxBatchOpenInEditor: "Apri {0} video nell'Editor",
    wildcardsManager: "Gestione Wildcard",
    wildcardsManageBtn: "Gestisci",
    wildcardsSaveSelection: "Salva come wildcard",
    wildcardsSearchPlaceholder: "Cerca chiave…",
    wildcardsSearchContent: "Cerca nei valori",
    wildcardsFilterAll: "Tutte",
    wildcardsFilterCustom: "Custom",
    wildcardsFilterOverrides: "Override",
    wildcardsFilterGarage: "Garage",
    wildcardsFilterWorkflow: "Workflow",
    wildcardsNew: "Nuova",
    wildcardsImport: "Importa",
    wildcardsExport: "Esporta",
    wildcardsInsertPrompt: "Inserisci nel prompt",
    wildcardsCopyToken: "Copia token",
    wildcardsTokenCopied: "Copiato",
    wildcardsCustomizeOverride: "Personalizza (Override)",
    wildcardsCloneCustom: "Clona",
    wildcardsRestoreDefault: "Ripristina default",
    wildcardsRename: "Rinomina",
    wildcardsDelete: "Elimina",
    wildcardsModeVisual: "Visuale",
    wildcardsModeCode: "Codice (YAML/TXT)",
    wildcardsGarageNotice: "Sincronizzata da ComfyUI-Garage (sola lettura). Clicca Personalizza per creare un override utente sicuro.",
    wildcardsOverrideNotice: "Override del default Garage ({0} voci). Ripristinando torni alla versione Garage.",
    wildcardsAddItem: "Aggiungi voce",
    wildcardsPasteList: "Incolla lista",
    wildcardsPastePlaceholder: "Incolla una voce per riga…",
    wildcardsPasteApply: "Aggiungi righe",
    wildcardsDeduplicate: "Deduplica",
    wildcardsSortAZ: "Ordina A–Z",
    wildcardsAiGenerate: "Genera con IA",
    wildcardsFilterItems: "Filtra voci…",
    wildcardsUnsaved: "Modifiche non salvate",
    wildcardsDiscard: "Scarta",
    wildcardsSave: "Salva",
    wildcardsSaved: "Salvato",
    wildcardsPlaygroundTitle: "Playground Live",
    wildcardsPlaygroundTemplate: "Template di test",
    wildcardsPlaygroundCount: "Campioni",
    wildcardsPlaygroundSeed: "Seed (auto)",
    wildcardsPlaygroundReroll: "Estrai",
    wildcardsPlaygroundUnresolved: "Non risolti:",
    wildcardsPlaygroundDirtyHint: "Test della versione salvata — salva per vedere le modifiche",
    wildcardsUsedBy: "Usata da",
    wildcardsUsedByNone: "Nessun riferimento trovato",
    wildcardsNoSelection: "Seleziona una wildcard dall'albero o creane una nuova.",
    wildcardsCreateTitle: "Crea nuova wildcard",
    wildcardsKeyLabel: "Chiave wildcard (es. custom/lighting/neon)",
    wildcardsCreateBtn: "Crea",
    wildcardsConfirmDiscard: "Scartare le modifiche non salvate?",
    wildcardsConfirmDelete: "Eliminare la wildcard utente __{0}__?",
    wildcardsConfirmRestore: "Rimuovere l'override per __{0}__ e ripristinare Garage?",
    wildcardsAiTitle: "Generatore IA Wildcard",
    wildcardsAiPromptPlaceholder: "Descrivi le voci da generare (es. vicoli neon piovosi)…",
    wildcardsAiCount: "Quantità",
    wildcardsAiUseSyntax: "Usa sintassi {a|b}",
    wildcardsAiRun: "Genera",
    wildcardsAiAddSelected: "Aggiungi {0} selezionate",
    wildcardsAiNeedLlm: "Configura un LLM in Impostazioni → Prompt Assist per usare la generazione IA.",
    wildcardsAiOpenSettings: "Apri Impostazioni LLM",
    wildcardsImportTitle: "Importa / Esporta Wildcard",
    wildcardsImportChooseFile: "Scegli file .yaml / .txt",
    wildcardsImportNamespace: "Namespace destinazione",
    wildcardsImportConflict: "In caso di conflitto",
    wildcardsConflictRename: "Rinomina (mantieni entrambi)",
    wildcardsConflictSkip: "Salta esistenti",
    wildcardsConflictOverwrite: "Sovrascrivi",
    wildcardsImportPrefixYaml: "Prefissa le chiavi YAML con il namespace",
    wildcardsImportRun: "Importa",
    wildcardsExportScope: "Ambito",
    wildcardsExportAllUser: "Tutte le wildcard utente",
    wildcardsExportSelectedKey: "Chiave selezionata",
    wildcardsExportFormat: "Formato",
    wildcardsExportDownload: "Scarica file",
    wildcardsExpandAll: "Espandi tutto",
    wildcardsCollapseAll: "Comprimi tutto",
    wildcardsFolderToggleHint: "Clic o doppio clic per espandere/comprimere",
  },

  es: {
    appName: "IVIai Studio",
    tagline: "Hub de workflows ComfyUI",
    language: "Idioma",

    execute: "Generar",
    outputsTitle: "Salidas",
    hideOutputs: "Ocultar salidas",
    showOutputs: "Mostrar salidas",
    zoomIn: "Acercar",
    zoomOut: "Alejar",
    zoomReset: "Restablecer zoom (100%)",
    settingsTabAbout: "Acerca de y Licencia",
    aboutSectionTitle: "Licencia y Atribución",
    aboutDerivedFrom: "Derivado de ForgeHub (c) 2025 huchukato",
    aboutLicenseSummary: "Distribuido bajo Business Source License 1.1 (BSL 1.1), con transición a Apache License 2.0 a los 24 meses del primer lanzamiento público de cada versión.",
    aboutLicenseTab: "LICENSE (BSL 1.1)",
    aboutNoticeTab: "NOTICE",
    aboutCopy: "Copiar",
    aboutCopied: "Copiado",
    aboutStatusTitle: "Ver licencia y avisos legales",
    outputsHiddenNotice: "Medios de salida ocultos",
    filter_all: "Todo",
    filter_image: "Imágenes",
    filter_video: "Vídeos",
    filter_audio: "Audio",
    promptAssist: "Asistente de prompt",
    workflowDoc: "Guía",
    workflowDocTitle: "Guía del Workflow",
    workflowDocPin: "Fijar panel",
    workflowDocUnpin: "Desfijar panel",
    workflowDocToc: "Contenido",
    workflowDocCopy: "Copiar",
    workflowDocCopied: "Copiado",
    workflowDocInsertPrompt: "Usar en Prompt",
    workflowDocApplyPreset: "Aplicar Receta",
    workflowDocPresetApplied: "¡Aplicada!",
    workflowDocLoading: "Cargando guía...",
    workflowDocEmpty: "No hay documentación disponible para este workflow.",
    collapseSidebar: "Ocultar panel de workflows",
    expandSidebar: "Mostrar panel de workflows",
    settings: "Ajustes",
    library: "Biblioteca",
    jobsGenerating: "generando",
    jobsQueued: "en cola / cold start",
    jobsDownloading: "descargando",
    jobsHistory: "Historial de trabajos",
    jobsActive: "Activos",
    jobsCancelAll: "Cancelar todos",
    jobsAll: "Todos",
    jobsSuccess: "Éxito",
    jobsError: "Error",
    jobsCancelled: "Cancelados",
    jobsSearch: "Buscar prompt, modelo o error…",
    jobsEmpty: "Aún no hay trabajos registrados.",
    importToForm: "Importar al formulario",
    usePromptOnly: "Usar solo el prompt",
    openFullHistory: "Abrir historial completo",
    fileRemoved: "Archivo eliminado",
    downloadSize: "Descarga",
    execTime: "Ejecución",
    queueTime: "Cola",
    batchQueueTime: "Cola batch",
    downloadTime: "DL",
    totalTime: "Total",
    parametersLabel: "Parámetros",
    missingInputsNotice: "Parámetros importados, pero algunos archivos de entrada ya no están en disco: {0}",
    workflowMissingNotice: "El workflow '{0}' ya no está disponible en el catálogo.",
    resetDefaults: "Restablecer valores",
    resetDefaultsTitle: "Restablecer los parámetros predeterminados de este workflow",
    stop: "Detener",
    loadingWorkflows: "Cargando workflows…",
    outputsEmpty: "Los medios generados\naparecen aquí",

    searchWorkflows: "Buscar workflows…",
    noWorkflows: "No hay workflows en esta categoría.",
    favoritesOnly: "Solo favoritos",
    addFavorite: "Añadir a favoritos",
    removeFavorite: "Quitar de favoritos",
    noFavoriteWorkflows: "Aún no hay workflows favoritos.",
    showAllWorkflows: "Mostrar todos los workflows",
    workflowsSection: "Workflows",
    favoritesOnlyDefaultLabel: "Mostrar solo workflows favoritos por defecto",
    favoritesOnlyDefaultHint: "Define el estado inicial de la casilla 'Solo favoritos' en el panel izquierdo al abrir IVIai Studio.",
    filterAll: "Todos",
    filterV2: "V2",
    filterV1: "V1",
    hideMigratedV1: "Ocultar V1 migrados a V2",
    ephemeralV2Notice: "Workflow V1 — se ejecutará mediante transpilación V2 efímera en este worker solo-V2.",
    categories: { agent: "Agente", video: "Vídeo", image: "Imagen", audio: "Audio", other: "Otro" },

    secPrompt: "Prompt",
    secEnhancer: "Enhancer (QwenVL)",
    secGeneration: "Generación",
    secPost: "Post-procesado",
    secAdvanced: "Avanzado",
    sizeAutoHint: "Sigue automáticamente la proporción de la imagen de entrada",
    postPassthrough: "Desactivado",
    qualityCompact: "Compacta (60)",
    qualityStandard: "Estándar (75)",
    qualityHigh: "Alta (90)",
    secParameters: "Parámetros",
    enhancerBadge: "el prompt pasa por QwenVL-Mod",
    enhancerPreviewBtn: "Mejorar",
    enhancerPreviewing: "Mejorando…",
    enhancerAutoDisabledNote: "QwenVL del worker se desactivó automáticamente tras usar Mejorar manual para evitar doble mejora — reactívalo si lo deseas.",
    enhancerCancel: "Cancelar",
    enhancerRunningStatus: "Mejorando prompt… ({0}s)",
    enhancerReadyTitle: "Mejora lista",
    enhancerConflictWarning: "Editaste el prompt mientras la mejora estaba en curso.",
    enhancerOriginalLabel: "Original enviado",
    enhancerSuggestedLabel: "Sugerido (editable)",
    enhancerApplyBtn: "Aplicar",
    enhancerAppendBtn: "Añadir al final",
    enhancerRetryBtn: "Reintentar",
    enhancerDiscardBtn: "Descartar",
    enhancerRestoreOriginalBtn: "Restaurar original",
    enhancerViewOriginalBtn: "Ver original",
    enhancerHideOriginalBtn: "Ocultar original",
    enhancerRestoredOriginalLabel: "Original antes de mejorar",
    enhancerPendingBannerRunning: "Mejora de prompt en curso ({0}s)…",
    enhancerPendingBannerReady: "Mejora de prompt lista para revisar",
    enhancerExecuteRunningConfirm: "Una mejora de prompt aún está en curso. ¿Ejecutar igualmente con el prompt actual?",
    enhancerExecuteReadyConfirm: "Hay una sugerencia de mejora lista sin aplicar. ¿Ejecutar igualmente con el prompt actual?",
    translatorAutoBackTranslate: "Retraducir",
    translatorAutoBackTranslateTitle: "Traducir automáticamente el prompt en inglés mejorado a tu idioma nativo para verificar",
    seedModeAuto: "Auto",
    seedModeFixed: "Fijo",
    seedModeAutoTitle: "Aleatorio automático tras cada ejecución (y por elemento del lote)",
    seedModeFixedTitle: "Seed fijo (se mantiene igual entre ejecuciones)",
    seedRollNowTitle: "Generar un nuevo seed aleatorio ahora",
    seedUseImportedOriginal: "Usar seed original del trabajo ({0})",
    seedAutoTag: "auto",
    enhancerSendImages: "Enviar imágenes de referencia al LLM (Visión)",
    enhancerSendImagesHint: "Adjunta imágenes de entrada al mejorar prompts I2V/Edit; usa solo texto si el modelo no soporta visión.",
    storyboardVisualBtn: "Storyboard",
    storyboardRawTextBtn: "Texto sin formato",
    storyboardTitle: "Storyboard",
    storyboardTitleLtx: "Storyboard LTX",
    storyboardSceneSingular: "escena",
    storyboardScenePlural: "escenas",
    storyboardEach: "c/u",
    storyboardAuto: "auto",
    storyboardAddScene: "Añadir escena",
    storyboardSceneBadge: "Escena",
    storyboardScenePlaceholder: "Describe la escena #{0}...",
    storyboardDurationTitle: "Duración de la escena en segundos (vacío = división uniforme)",
    storyboardMoveUp: "Subir",
    storyboardMoveDown: "Bajar",
    storyboardRemoveScene: "Eliminar escena",
    storyboardReplaceKeyframe: "Reemplazar fotograma clave desde disco",
    storyboardUploadKeyframe: "Subir fotograma clave desde disco",
    storyboardPickKeyframe: "Elegir imagen o fotograma de Salidas",
    storyboardClearKeyframe: "Quitar fotograma clave",
    storyboardEnhanceAllBtn: "Mejorar storyboard",
    storyboardEnhanceSceneBtn: "Mejorar escena",
    storyboardEnhanceAllRunning: "Mejorando storyboard… ({0}s)",
    storyboardAllReadyTitle: "Mejora del storyboard lista",
    storyboardAllApplyBtn: "Aplicar todo",
    storyboardRestoreAllBtn: "Restaurar storyboard original",
    translatorBtn: "Traducir",
    translatorTitle: "Traductor de Prompts",
    balancesRefreshTitle: "Actualizar saldos",
    balanceRunpodTooltip: "Saldo de RunPod ({0}) — haz clic para actualizar",
    balanceComfyPortalTooltip: "Créditos de Comfy.org no disponibles vía API — abrir platform.comfy.org",
    balanceComfyCreditsTooltip: "Créditos de Comfy.org — haz clic para actualizar",
    balanceGTranslateTooltip: "Cuota gratuita mensual de Google Cloud Translate (conteo local): {0} / 500.000 caracteres usados",
    balanceGTranslateOverTooltip: "Estimación mensual de Google Cloud Translate (conteo local): {0} caracteres (~${1})",
    balanceUnavailable: "No disponible",
    translatorSectionTitle: "Traductor de Prompts",
    translatorNativeLang: "Idioma nativo",
    translatorNativeAuto: "Auto (SO: {0})",
    translatorProvider: "Motor de traducción",
    translatorProviderGoogleFree: "Google Traductor (Gratis)",
    translatorProviderGoogleCloud: "Google Cloud Translation API",
    translatorProviderGemini: "Google Gemini (AI Studio)",
    translatorProviderLlm: "IVIai Studio LLM",
    translatorGoogleCloudKey: "API Key de Google Cloud",
    translatorGoogleCloudMonthlyChars: "Uso mensual: {0} / 500,000 caracteres",
    translatorGeminiKey: "API Key de Gemini",
    translatorGeminiModel: "Modelo Gemini",
    translatorGeminiModelsRefresh: "Cargar modelos",
    translatorGeminiModelCustom: "Personalizado / manual...",
    translatorGeminiModelsLoading: "Cargando modelos...",
    translatorLlmStatusOk: "LLM configurado",
    translatorLlmStatusMissing: "LLM no configurado",
    translatorOpenLlmSettings: "Configurar LLM",
    translatorTestBtn: "Probar traducción",
    translatorTesting: "Probando…",
    translatorTestOk: "OK: {0}",
    translatorAutoTranslate: "Auto-traducir",
    translatorTranslateNow: "Traducir ahora",
    translatorApplyBtn: "Aplicar al Prompt",
    translatorRevertBtn: "Revertir",
    translatorTranslating: "Traduciendo…",
    translatorSynced: "Sincronizado",
    translatorPaused: "En pausa",
    translatorDivergenceBanner: "El prompt en inglés fue modificado externamente.",
    translatorDivergenceUpdateNative: "Actualizar texto nativo",
    translatorDivergenceKeepNative: "Mantener texto anterior",
    translatorFallbackGoogleFree: "Usar Google Traductor (Gratis) ahora",
    translatorVisualContext: "Usar imagen seleccionada como contexto visual",
    translatorDirNativeToEn: "Traducir {0} → English",
    translatorDirEnToNative: "Traducir English → {0}",
    translatorSaveDefault: "Guardar como predeterminado",
    translatorSavedDefault: "Guardado",
    translatorPlaygroundTitle: "Playground de traducción",
    translatorPlaygroundClear: "Limpiar",
    translatorPlaygroundInsert: "Insertar en principal",
    translatorPlaygroundCollapse: "Contraer playground",
    translatorPlaygroundExpand: "Expandir playground",
    translatorMediaPanelTitle: "Medios de Entrada del Job",
    translatorMediaEmpty: "Arrastra imágenes/videos aquí o importa desde Outputs",
    translatorFromOutputs: "Desde Outputs",
    translatorUploadMedia: "Subir",
    translatorDescribeImage: "Describir (QwenVL)",
    translatorDescribingImage: "Describiendo…",
    translatorDescribeImageTooltip: "Extraer descripción en inglés de la imagen seleccionada con Qwen3.8-27B-Heretic y añadirla al prompt en inglés",
    translatorInsertRef: "Insertar ref.",
    translatorNativePromptLabel: "Prompt nativo ({0})",
    translatorFloatMode: "Panel flotante",
    translatorModalMode: "Vista modal",
    history: "Historial",
    historyLoading: "Cargando…",
    historyEmpty: "No hay prompts guardados en las salidas",
    noPrompt: "(sin prompt)",
    promptTrace: "Traza del prompt",
    traceFills: "se rellena al terminar",
    traceBody: "Aquí aparecen el prompt expandido (wildcards) y el final de QwenVL.",
    uploadVideo: "Subir vídeo",
    changeVideo: "Cambiar",
    uploadAudio: "Subir audio",
    changeAudio: "Cambiar",
    noParams: "No hay parámetros declarados en el .meta.json de este workflow.",

    selectMultiple: "Selección múltiple",
    exitSelection: "Salir de la selección",
    selectAll: "Seleccionar todo",
    deselectAll: "Deseleccionar todo",
    downloadZip: "Descargar ZIP",
    download: "Descargar",
    cancel: "Cancelar",
    delete: "Eliminar",
    deleting: "Eliminando…",
    useAsInput: "Usar como imagen de entrada",
    outputsEmptyLib: "Las salidas generadas aparecerán aquí.",
    previous: "Anterior (←)",
    next: "Siguiente (→)",
    capturing: "Capturando…",
    setCurrentFrame: "Usar fotograma actual",
    setLastFrame: "Usar último fotograma como referencia",
    useAsRef: "Usar como referencia",
    uploadFromDisk: "Disco",
    pickFromOutputs: "Outputs",
    pickFromOutputsTitle: "Elegir imagen o fotograma de video de Outputs",
    pickMediaFromOutputsTitle: "Elegir de Outputs",
    pickerBannerTitle: "Seleccionando para: {0}",
    pickerBannerImageHint: "Haz clic en una imagen para seleccionarla, o abre un video para capturar un fotograma",
    pickerBannerMediaHint: "Haz clic en un elemento para seleccionarlo para este campo",
    pickerCancel: "Cancelar selección",
    pickerCaptureFrameBadge: "Capturar fotograma",
    pickerContinueTitle: "¿Continuar seleccionando imágenes?",
    pickerContinueBody: "Añadido a {0} ({1}/{2}). Queda(n) {3} espacio(s) disponible(s). ¿Quieres seguir seleccionando de Outputs o finalizar y volver?",
    pickerContinueAction: "Seguir seleccionando",
    pickerFinishAction: "Finalizar y volver",
    useAsInputChooseTarget: "Enviar al campo de entrada",
    useAsInputAddedToast: "Añadido a {0}",
    openViewer: "Abrir visor",
    generationDetails: "Detalles de generación",
    toggleDetails: "Mostrar/ocultar detalles (I)",
    copy: "Copiar",
    copied: "Copiado",
    promptApplied: "Prompt aplicado",
    noJobMetadata: "No se encontró historial para este archivo.",
    embeddedMetaBadge: "Metadatos del archivo",
    inputsUsed: "Entradas usadas",
    jobOutputs: "Salidas de este trabajo",
    openInHistory: "Abrir en historial",
    removeFromHistory: "Quitar del historial",
    removeFromHistoryConfirm: "¿Quitar este registro del historial? El archivo en disco se conservará.",
    promptLabel: "Prompt",
    expandedPromptLabel: "Prompt expandido",
    fileSizeLabel: "Tamaño de archivo",
    createdAtLabel: "Creado",
    galleryModeLabel: "Galería de salidas",
    galleryModeContinuous: "Lista continua",
    galleryModePaged: "Paginada",
    galleryPageSize: "Elementos por página",
    loadMore: "Cargar más ({0} restantes)",
    loadingMore: "Cargando…",
    pageOf: "Página {0} / {1}",
    prevPage: "Ant",
    nextPage: "Sig",
    repeatCountTitle: "Número de repeticiones (1–500)",
    batchLabel: "Lote",
    batchStopRemaining: "Detener pendientes",
    batchStopRemainingTitle: "Detiene las ejecuciones pendientes (los trabajos en curso terminarán salvo que se cancelen individualmente)",
    batchSettingsLabel: "Ejecución por lotes",
    batchConcurrencyLabel: "Trabajos concurrentes máx.",
    batchConfirmLabel: "Confirmar lote desde",
    batchConfirmHint: "0 = no preguntar",
    batchConfirmPrompt: "¿Enviar {0} ejecuciones de \"{1}\"? (Las pendientes se pueden detener en cualquier momento.)",

    runpodServerless: "RunPod (Serverless / Pod)",
    apiKey: "API Key",
    apiKeySet: "(guardada — vacío = mantener)",
    getApiKey: "Obtén tu API key →",
    endpointId: "Endpoint ID o URL del Pod",
    detect: "Detectar desde la cuenta",
    detecting: "Detectando…",
    noEndpoints: "No se encontraron endpoints en esta cuenta",
    pickEndpoint: "— elige un endpoint —",
    switchEndpoint: "Cambiar endpoint de RunPod",
    refreshEndpoints: "Actualizar",
    openRunpodSettings: "Ajustes de RunPod",
    endpointNotInList: "Endpoint actual no encontrado en la lista activa",
    endpointNotSet: "sin definir",
    chatLlm: "Chat (LLM)",
    service: "Servicio",
    openaiCompat: "Endpoint compatible con OpenAI",
    selectModel: "— elige un modelo —",
    customModel: "Personalizado (escríbelo)",
    saveKeyHint: "Guarda la API key abajo para listar los modelos.",
    runpodKeyHint: "Usa la API key de RunPod de arriba — el cobro es por token en tu cuenta RunPod.",
    s3Section: "Almacenamiento de salida (S3)",
    s3ModeLabel: "Modo de descarga S3",
    s3ModeAuto: "Auto (Volumen del endpoint)",
    s3ModeRunpodVolume: "Volumen S3 dedicado de RunPod",
    s3ModeCloudflareR2: "Cloudflare R2 / S3 personalizado",
    s3ModeOff: "Desactivado",
    s3EndpointUrl: "URL del endpoint",
    s3BucketName: "Nombre del bucket",
    s3Region: "Región",
    s3CleanupAfterDownload: "Eliminar archivo remoto tras la descarga",
    s3TestConnection: "Probar conexión S3",
    s3Testing: "Probando…",
    s3TestOk: "Conexión S3 OK",
    s3DedicatedVolumePick: "Seleccionar volumen RunPod con S3…",
    s3RefreshVolumes: "Actualizar",
    s3NoS3Volumes: "No se encontraron volúmenes RunPod con S3",
    s3OffHint: "Las salidas Serverless >10 MB requieren S3 (los Pods no).",
    s3Hint: "Necesario para descargar salidas de video grandes — se suben al network volume del endpoint. Crea las credenciales en la consola de RunPod.",
    s3AccessId: "S3 Access ID",
    s3AccessSecret: "S3 Access Secret",
    s3Volume: "Network volume ID",
    s3Datacenter: "Datacenter",
    s3Detect: "Detectar desde el endpoint",
    s3Detecting: "Detectando…",
    s3AutoFilled: "Autocompletado desde {0}",
    s3NoVolume: "No hay ningún network volume adjunto a este endpoint",
    s3EndpointNotFound: "Endpoint no encontrado en esta cuenta de RunPod",
    save: "Guardar",
    saving: "Guardando…",
    close: "Cerrar",
    settingsGroupLocal: "IVIai Studio (Local)",
    settingsGroupRemote: "Remoto e Integraciones",
    settingsTabLocal: "Visual e Interfaz",
    settingsTabStorage: "Almacenamiento y Datos",
    settingsTabRunpod: "RunPod y S3",
    settingsTabComfyCloud: "Comfy Cloud",
    comfyCloudTitle: "Comfy Cloud (cloud.comfy.org)",
    comfyCloudBaseUrl: "URL base",
    comfyCloudBaseUrlHint: "Predeterminado: https://cloud.comfy.org (o URL de un Comfy API Deployment).",
    comfyCloudSendPartnerKey: "Enviar API key a Partner Nodes (api_key_comfy_org)",
    comfyCloudSendPartnerKeyHint: "Requerido por Partner Nodes de pago (Gemini, OpenAI, Seedream, etc.) en cloud.comfy.org. Consume créditos de tu cuenta Comfy.org.",
    comfyCloudCustomHostKeyWarning: "Aviso: la URL configurada no es https://cloud.comfy.org. Tu API key se enviará en extra_data a este host personalizado.",
    studioPartnerKeyLabel: "Clave Partner Nodes (api_key_comfy_org)",
    studioPartnerKeyInherit: "Heredar de Ajustes",
    studioPartnerKeyEnabled: "Enviar siempre",
    studioPartnerKeyDisabled: "No enviar nunca",
    comfyCloudRemoteCleanup: "Limpieza de medios remotos tras descarga",
    comfyCloudRemoteCleanupHint: "Elimina automáticamente los assets remotos en Comfy Cloud tras descargarlos localmente.",
    remoteCleanupOff: "Desactivado (conservar medios remotos)",
    remoteCleanupOutputs: "Eliminar solo salidas remotas",
    remoteCleanupAll: "Eliminar salidas remotas y entradas subidas",
    studioRemoteCleanupLabel: "Limpieza de medios remotos",
    studioRemoteCleanupInherit: "Heredar de Ajustes",
    studioRemoteCleanupHint: "Elimina los assets remotos en Comfy.org solo tras completar la descarga local.",
    comfyCloudTestConn: "Probar conexión",
    comfyCloudTesting: "Probando…",
    comfyCloudConnected: "Conectado",
    comfyCloudGetKey: "Administrar claves API de Comfy Cloud",
    settingsTabLlm: "Asistente Prompt (LLM)",
    settingsUnsavedChanges: "Cambios remotos/backend sin guardar",
    settingsLocalAutoSaved: "Las preferencias locales se aplican al instante",
    settingsStatusConfigured: "Configurado",
    settingsStatusKeyMissing: "API key requerida",
    batchConfirmSection: "Confirmación de seguridad de lotes",
    appUpdatesSection: "Aplicación",
    runpodConcurrencySection: "Concurrencia de trabajos y workers RunPod",
    runpodHealthReady: "Listo",
    runpodHealthInit: "Cold start",
    runpodHealthThrottled: "Limitado",
    runpodHealthOffline: "Offline",
    runpodHealthOnline: "Online",
    runpodPodStart: "Iniciar",
    runpodPodStop: "Detener",
    runpodPodRestart: "Reiniciar",
    runpodPodAutoStop: "Auto-stop",
    runpodPodClearAutoStop: "Quitar",
    runpodOpenComfyUi: "ComfyUI",
    runpodPodStoppedHint: "Inicia el Pod antes de seleccionarlo.",
    runpodWorkersMinLabel: "Workers mín",
    runpodWorkersMaxLabel: "Workers máx",
    runpodIdleTimeoutLabel: "Idle timeout (s)",
    runpodExecTimeoutLabel: "Timeout ejec. (s)",
    runpodScalerTypeLabel: "Tipo scaler",
    runpodScalerValueLabel: "Valor scaler",
    runpodApplyConfig: "Aplicar config",
    runpodApplyingConfig: "Aplicando...",
    runpodApplyConfigDone: "Configuración Serverless actualizada.",
    runpodPurgeQueue: "Vaciar cola",
    runpodPurgeQueueConfirm: "¿Vaciar {0} trabajo(s) en cola?",
    runpodPurgeQueueDone: "Se vaciaron {0} trabajo(s) de la cola.",
    runpodPresetEconomy: "Económico",
    runpodPresetInteractive: "Interactivo",
    runpodPresetBatch: "Batch Turbo",
    runpodPodControlTitle: "Control del Pod",
    livePreviewTitle: "Vista previa en vivo",
    livePreviewDownload: "Descargar preliminar",
    livePreviewAbort: "Abortar generación",
    livePreviewEmpty: "Esperando el primer fotograma...",
    modeRunpod: "RunPod Control Center",
    runpodCenterCompute: "Pod/Serverless",
    runpodCenterLogs: "Logs",
    runpodCenterVolumes: "Almacenamiento",
    runpodFreeVram: "Liberar VRAM",
    runpodTerminatePod: "Terminar",
    livePreviewToggleLabel: "Vista previa en vivo",
    livePreviewComfyCloudHint: "Vista previa en vivo — En Comfy.org depende de fotogramas o salidas intermedias de la API remota (sin video paso a paso)",
    livePreviewStudioTitle: "Vista previa en vivo",
    livePreviewStudioMode: "Modo",
    livePreviewStudioSampler: "Sampler destino",
    livePreviewStudioTaehv: "Modelo TAEH",
    livePreviewStudioDefaultOn: "Activo por defecto",
    stageQueued: "En cola",
    stageMedia: "Medios",
    stageExecuting: "Ejecución",
    stageDownload: "Descarga",
    runpodNewCompute: "+ Nuevo Pod / Serverless",
    runpodModalCreatePod: "Crear RunPod Pod",
    runpodModalCreateServerless: "Crear Endpoint Serverless",
    runpodModalCreatePopulate: "Poblar Storage (Pod CPU auto-terminable)",
    runpodPresetPodGpu: "Pod GPU",
    runpodPresetPodCpu: "Pod CPU Mant.",
    runpodPresetPopulate: "Poblar Storage",
    runpodPresetServerless: "Serverless Prod",
    runpodPresetsLabel: "Presets:",
    runpodNameLabel: "Nombre",
    runpodDockerImageLabel: "Imagen Docker (Docker Hub)",
    runpodDockerCustomToggle: "Personalizada",
    runpodDockerListToggle: "Usar lista Docker Hub",
    runpodDockerLoading: "Cargando etiquetas...",
    runpodVolumeSection: "Network Volume (Storage)",
    runpodNewVolumeBtn: "Nuevo Volumen",
    runpodNoVolumeOption: "Sin Network Volume (efímero)",
    runpodVolumeNamePlaceholder: "Nombre del volumen",
    runpodVolumeMinGbError: "El tamaño mínimo de un volumen RunPod es 10 GB.",
    runpodDatacenterLabel: "Data Center",
    runpodDatacenterGpuAvail: "Disponibilidad GPU en {0}",
    runpodDatacenterCpuAvail: "Disponibilidad CPU en {0}",
    runpodNoCpuTag: "Sin CPU",
    runpodDcNoCpuWarning: "No hay instancias CPU disponibles actualmente en {0}. La carga inicial de modelos requerirá un Pod GPU de respaldo (auto-terminado al finalizar).",
    runpodDcNoCpuCheapestGpu: "GPU más económica disponible: {0} (${1}/h · ~${2} / ~{3} min)",
    runpodPopulateGpuFallbackWarn: "Sin CPU disponible en {0} — usando GPU de respaldo (${1}/h · ~${2} / ~{3} min). La auto-terminación está activa para evitar cargos ociosos.",
    runpodPopulateGpuCostWarn: "Modo GPU seleccionado (${0}/h · ~${1} / ~{2} min). CPU es más económica si está disponible; mantén activa la auto-terminación.",
    runpodPopulateNoGpuAvail: "No hay GPU disponible en este datacenter para poblar el volumen.",
    runpodFinBalanceLabel: "Saldo",
    runpodFinBurnLabel: "Costo actual",
    runpodFinRunwayLabel: "Duración est.",
    runpodFinRunwayWarn: "Saldo bajo: se agota en {0}",
    runpodFinRunwayCrit: "Saldo crítico: se agota en {0}",
    runpodFinStorageOnly: "solo storage: {0}",
    runpodFinTopUpBtn: "Recargar",
    runpodFinDaysShort: "d",
    runpodFinOverYear: "> 1 año",
    runpodServerlessVolumeRequired: "Los endpoints Serverless requieren un Network Volume o Global Volume pre-poblado para evitar descargar modelos en cada inicio en frío.",
    runpodCreateVolumeNowBtn: "Crear Volumen ahora",
    runpodEphemeralBadge: "Efímero",
    runpodEphemeralPodWarn: "Pod efímero: los modelos (~{0} GB) se descargarán en el primer arranque usando esta GPU (~{1} min · ~${2}) con VOLUME_READ_ONLY=false y se eliminarán al terminar el Pod.",
    runpodEphemeralProfileRequired: "Selecciona al menos un perfil MODEL_PROFILES para un Pod efímero.",
    runpodPodAddModelsBtn: "Modelos",
    runpodPodDownloadModelsBtn: "Descargar en el Pod",
    podPreparingBanner: "El Pod seleccionado aún se está preparando ({0}) — el envío de workflows no está disponible hasta que esté listo.",
    podUnavailableTooltip: "Pod no disponible: esperando que finalice el arranque / carga de modelos",
    openRunpodControlCenterBtn: "Abrir Control Center",
    settingsNavRunpodControl: "RunPod Control Center",
    noRunpodEndpointBanner: "No RunPod Pod or Serverless endpoint configured — create or select one in RunPod Control Center to submit workflows.",
    noRunpodEndpointTooltip: "Configure or select a RunPod Pod/Serverless endpoint to execute workflows",
    podOfflineBanner: "The selected Pod is offline or terminated — select or create another Pod/Serverless in RunPod Control Center.",
    podFailedBanner: "ComfyUI failed to start on the selected Pod — check Logs or restart the Pod in RunPod Control Center.",
    runpodHighPerfBadge: "Alto rendimiento",
    runpodVolumeEstMonthly: "~${0}/mes (${1}/GB)",
    runpodVolumeTypeRegional: "Network Volume (Regional)",
    runpodVolumeTypeGlobal: "Global Volume",
    runpodGlobalVolumesTitle: "Global Volumes",
    runpodGlobalVolumeHint: "Accesible entre regiones, escala automáticamente sin límite fijo de GB.",
    runpodGlobalVolumeNamePlaceholder: "Nombre del volumen global",
    runpodGlobalVolumeEmpty: "No se encontraron volúmenes globales.",
    runpodVolumeExtendBtn: "Extender / Renombrar",
    runpodVolumeRenameBtn: "Renombrar",
    runpodVolumeDeleteBtn: "Eliminar",
    runpodVolumeInUseBadge: "En uso ({0})",
    runpodVolumeExtendIrreversible: "Advertencia: el tamaño solo puede aumentar y no se puede reducir después.",
    runpodVolumeExtendPrompt: "El nuevo tamaño debe ser >= {0} GB y <= 4096 GB.",
    runpodVolumeDeleteConfirm: "Escribe \"{0}\" para eliminar permanentemente este volumen y todos sus datos:",
    runpodVolumeInUseWarning: "Este volumen está conectado a: {0}. Desconéctalos o termínalos primero.",
    runpodVolumeSaveBtn: "Guardar",
    runpodDeleteServerlessConfirm: "Escribe \"{0}\" para eliminar permanentemente este endpoint Serverless:",
    runpodHardwareLabel: "Hardware",
    runpodAvailInRegion: "Disponibilidad en {0}",
    runpodAvailGlobal: "Disponibilidad global",
    runpodLoadingHardware: "Consultando disponibilidad...",
    runpodUnavailable: "No disponible",
    runpodOutOfCapacity: "Sin capacidad",
    runpodGenLatest: "Última generación",
    runpodGenPrevious: "Generación anterior",
    runpodGenAll: "Todas",
    runpodWorkerPriority: "Prioridad de worker",
    runpodPriorityAvailability: "Disponibilidad",
    runpodPriorityLeastVram: "Menor VRAM",
    runpodPriorityMostVram: "Mayor VRAM",
    runpodPriorityLowestCost: "Menor costo",
    runpodReadOnlyLabel: "VOLUME_READ_ONLY=true (recomendado para GPU; desmarca para mantenimiento)",
    runpodAutoPopulateLabel: "Descargar modelos automáticamente al iniciar (VOLUME_AUTOPOPULATE=true)",
    runpodAutoTerminateLabel: "Terminar automáticamente el Pod CPU al completar la descarga",
    runpodShowPorts: "Puertos",
    runpodHidePorts: "Ocultar puertos",
    runpodExposedPorts: "Puertos expuestos",
    runpodEnableFlashboot: "Activar FlashBoot",
    runpodProfilesSection: "MODEL_PROFILES",
    runpodProfilesServerlessHint: "Perfiles esperados en el volumen (Serverless no descarga en arranque en frío).",
    runpodProfilesPodHint: "Para poblar un volumen vacío económicamente (~$0.06/h), usa el preset Poblar Storage.",
    runpodProfilesPopulateHint: "Inicia un Pod CPU económico, descarga los modelos faltantes y se termina automáticamente al finalizar.",
    runpodEstimatedLabel: "Estimado:",
    runpodExceedsVolume: "(¡excede el volumen!)",
    runpodCreateAction: "Crear",
    runpodCreatingAction: "Creando...",
    runpodStartPopulateAction: "Iniciar y Monitorear",
    runpodPopulateVolumeBtn: "Poblar (CPU)",
    runpodPopulateMonitorTitle: "Monitor de Poblado de Storage",
    runpodPopulateCancelBtn: "Cancelar y Terminar",
    runpodImageRequiredError: "Selecciona o ingresa una imagen Docker.",
    runpodVolumeRequiredPopulateError: "Selecciona un Network Volume para poblar.",
    runpodMaintOptionsTitle: "Opciones de mantenimiento (update-models.sh)",
    runpodLogsTargetLabel: "Destino",
    runpodLogsWorkerLabel: "Worker",
    runpodLogsNoWorkers: "No hay workers activos ahora — los logs aparecen mientras un worker está en ejecución.",
    runpodLogsNoTarget: "Selecciona un Pod o endpoint Serverless para inspeccionar logs.",
    runpodLogsFilterPlaceholder: "Filtrar logs...",
    runpodLogsAutoScroll: "Auto-scroll",
    runpodLogsRefresh: "Actualizar",
    runpodLogsClear: "Limpiar",
    runpodLogsCopy: "Copiar",
    runpodLogsDownload: "Descargar",
    runpodLogsStopStream: "Detener stream",
    runpodLogsEmpty: "No hay logs cargados.",
    runpodLogsOpenBtn: "Logs",
    runpodNewPod: "+ Nuevo Pod",
    runpodNewServerless: "+ Nuevo Serverless",
    runpodCpuMaintPod: "Crear Pod mantenimiento CPU",
    runpodLiveStream: "Stream en vivo",
    runpodUpdateModels: "Actualizar modelos",
    runpodModeServerless: "Serverless",
    runpodModePod: "Pod (cola secuencial)",
    runpodRemoteWorkersLabel: "Máx. workers remotos",
    runpodRemoteWorkersBadge: "Máx. {0} worker(s)",
    runpodCheckEndpoint: "Actualizar desde RunPod",
    runpodMatchRemote: "Igualar a RunPod ({0})",
    runpodSetToOne: "Poner en 1",
    runpodPodConcurrencyHint: "Los Pods ejecutan ComfyUI secuencialmente (1 trabajo a la vez). Mantener la concurrencia local en 1 evita largas esperas en cola.",
    runpodAboveRemoteHint: "La concurrencia local ({0}) supera el límite actual de workers ({1}). Los trabajos extra esperarán en la cola de RunPod salvo que aumentes el máximo abajo.",
    runpodHighConcurrencyHint: "Una concurrencia alta puede iniciar varios workers GPU a la vez y multiplicar los costos de arranque y uso.",
    runpodRemoteScaleTitle: "Actualizar máx. workers Serverless en RunPod",
    runpodRemoteScaleHint: "Actualiza directamente workers.max en tu endpoint Serverless de RunPod (1–50). Afecta a todos los clientes de este endpoint.",
    runpodSyncLocalCheckbox: "También ajustar los trabajos concurrentes locales de IVIai Studio a este valor",
    runpodApplyRemoteWorkers: "Aplicar en RunPod",
    runpodApplyingRemoteWorkers: "Actualizando…",
    runpodApplyRemoteConfirm: "¿Actualizar el endpoint RunPod Serverless '{0}' para permitir hasta {1} worker(s) concurrentes? Esto modifica tu configuración remota en RunPod y puede aumentar el costo de GPU en lotes.",
    runpodApplyRemoteDone: "Endpoint RunPod Serverless actualizado a máx. {0} worker(s).",
    dataDirSection: "Carpeta de almacenamiento de datos",
    dataDirActive: "Carpeta activa",
    dataDirInputLabel: "Ruta de la carpeta",
    dataDirPlaceholder: "Deja vacío o pulsa Examinar para elegir una carpeta",
    dataDirBrowse: "Examinar…",
    dataDirApply: "Aplicar",
    dataDirApplying: "Aplicando…",
    dataDirResetDefault: "Restablecer predeterminada",
    dataDirCopySettings: "Copiar ajustes actuales si la carpeta destino no tiene ninguno",
    dataDirCopySettingsHint: "Si ya existe settings.json en el destino, nunca se sobrescribe.",
    dataDirChangedNotice: "Carpeta de datos actualizada de inmediato.",
    dataDirSourceDefault: "Predeterminada",
    dataDirSourceCustom: "Personalizada",
    dataDirSourceCli: "CLI --data-dir",
    dataDirSourceEnv: "Entorno",
    dataDirSourceFallback: "Fallback",
    dataDirCliHint: "Esta sesión inició con --data-dir. Aplicar una carpeta aquí actualiza la sesión al instante y la guarda en la configuración.",
    dataDirFallbackBanner: "La carpeta de datos configurada '{0}' no está disponible — usando fallback '{1}'.",
    dataDirFallbackReason: "Motivo: {0}",
    dataDirOpenSettings: "Abrir ajustes",
    storageCleanupButton: "Limpiar datos generados…",
    storageCleanupTitle: "Limpiar datos generados y reiniciar historial",
    storageCleanupWarning: "Acción irreversible: todos los medios generados, entradas subidas, miniaturas, historial de trabajos/prompts y borradores guardados en esta carpeta se eliminarán de forma definitiva y no se podrán recuperar.",
    storageCleanupBaseDir: "Carpeta base a limpiar",
    storageCleanupLoading: "Calculando archivos y tamaño…",
    storageCleanupOutputs: "Salidas (imágenes, vídeos, audio)",
    storageCleanupUploads: "Archivos de entrada subidos",
    storageCleanupThumbs: "Caché de miniaturas",
    storageCleanupDatabase: "Base de generaciones y prompts (jobs.db)",
    storageCleanupDatabaseDetail: "{0} trabajos, {1} lotes",
    storageCleanupSettings: "Ajustes guardados (settings.json — tokens API, S3, LLM)",
    storageCleanupTotal: "Total a eliminar definitivamente",
    storageCleanupPreservedHint: "Los workflows y wildcards sincronizados se conservan. También se limpiarán los borradores del formulario en el navegador (localStorage).",
    storageCleanupKeepSettings: "Mantener API Token, S3, LLM y demás ajustes",
    storageCleanupKeepSettingsHint: "Desmarca para borrar también credenciales y ajustes en settings.json.",
    storageCleanupActiveBlocked: "No se puede limpiar mientras haya trabajos o lotes activos. Espera a que terminen o cancélalos primero.",
    storageCleanupConfirmLabel: "Escribe YES (en mayúsculas) para confirmar la eliminación definitiva:",
    storageCleanupConfirmPlaceholder: "YES",
    storageCleanupConfirmButton: "Eliminar definitivamente",
    storageCleanupRunning: "Eliminando…",
    storageCleanupDone: "Se eliminaron {0} archivo(s) ({1}) y se reinició la base de generaciones.",
    storageCleanupSkipped: "No se pudieron eliminar {0} archivo(s) (posiblemente en uso).",
    storageCleanupFilesCount: "{0} archivos",
    updateAvailable: "IVIai Studio v{0} disponible",
    updateIgnoreVersion: "Ignorar esta versión",
    updateIgnoredNotice: "Versión v{0} ignorada. Puedes retomar la actualización en cualquier momento en Configuración → Aplicación.",
    updateDismissedNotice: "Aviso cerrado para esta sesión. También puedes actualizar en cualquier momento en Configuración → Aplicación.",
    updateWhatsNew: "Novedades",
    updateInstallNow: "Actualizar ahora",
    updateManualDownload: "Descarga manual",
    updateDownloading: "Descargando actualización...",
    updateVerifying: "Verificando SHA-256...",
    updateRestarting: "Reiniciando IVIai Studio...",
    updateActiveJobsWarning: "Hay trabajos o renders activos. Actualizar ahora interrumpirá los procesos locales y reiniciará la app.",
    updateAutoCheckLabel: "Buscar actualizaciones automáticamente al iniciar",
    updateAutoCheckDesc: "Comprueba una vez al abrir IVIai Studio y muestra un banner discreto si hay una nueva versión disponible.",
    updateLater: "Más tarde",
    updateNoNotes: "No hay notas de lanzamiento disponibles para esta versión.",
    updateDownload: "Descargar",
    updateDetails: "Novedades",
    updateCheck: "Buscar actualizaciones",
    updateUpToDate: "v{0} — actualizado",
    updateNoReleases: "v{0} — sin releases publicadas",
    updateFailed: "Error al buscar actualizaciones",

    promptPlaceholder: "Prompt — escribe __ para wildcards (ej. __pmp/act*__)",
    browseOptions: "Ver opciones",
    typePlaceholder: "Escribe…",
    send: "Enviar",

    backendUrl: "URL del backend",
    backendUrlHint: "Vacío = mismo origen (GUI servida por el backend)",
    chatModel: "Modelo de chat",
    backendGguf: "GGUF (local)",
    backendHf: "HF Transformers",
    model: "Modelo",
    maxTokens: "Max tokens",
    temperature: "Temperatura",
    enableThinking: "Activar thinking",
    noWorkflowSelected: "Ningún workflow seleccionado",
    welcomeTitle: "Hola, soy IVIai Studio",
    welcomeBody: "Selecciona un workflow y dime qué hacer. Puedo ajustar parámetros y ejecutarlo en ComfyUI.",
    userInitial: "U",
    assistantInitial: "Q",
    thinking: "Pensando",
    placeholder: "ej. pon 25 steps y lanza el workflow...",
    addImage: "Añadir imagen",
    output: "Salida",
    thinkingStatus: "Qwen está pensando…",
    errorPrefix: "Error: {0}",

    modeWorkflows: "Workflows",
    modeOutputs: "Salidas",
    expandToLibrary: "Expandir a Biblioteca",
    collapseToCompact: "Panel compacto",
    chatEmptyHint: "Pide ayuda para escribir tu prompt — la respuesta se puede insertar en el campo Prompt.",
    chatUseAsPrompt: "Usar como prompt",
    expandHistory: "Expandir Historial",
    selectJobHint: "Selecciona un trabajo de la lista para ver la vista previa y los parámetros.",
    copyPrompt: "Copiar prompt",
    copyError: "Copiar error",
    librarySearchPlaceholder: "Buscar prompts, metadatos, parámetros, workflows… (/)",
    libraryFavorites: "Favoritos",
    libraryAllMedia: "Todos los medios",
    libraryWorkflowsFilter: "Workflows",
    libraryUnlinkedOutputs: "Externos / Otros",
    librarySubfoldersFilter: "Carpetas",
    libraryRootFolder: "Raíz",
    libraryDateFilter: "Período",
    libraryDateAll: "Todo",
    libraryDateToday: "Hoy",
    libraryDate7d: "7d",
    libraryDate30d: "30d",
    librarySortNewest: "Más recientes",
    librarySortOldest: "Más antiguos",
    librarySortLargest: "Mayor tamaño",
    librarySortName: "Nombre A–Z",
    librarySortFavorites: "Favoritos primero",
    libraryReindex: "Sincronizar carpeta",
    libraryReindexing: "Sincronizando…",
    libraryReindexDone: "Sincronizado ({0} archivos, +{1} nuevos)",
    libraryClearFilters: "Limpiar filtros",
    libraryNoResults: "Ninguna salida coincide con la búsqueda o filtros actuales.",
    libraryStorageUsage: "{0} archivos · {1}",
    librarySelectHint: "Selecciona una imagen, vídeo o audio para inspeccionar su prompt y metadatos.",
    libraryInspectorToggle: "Alternar inspector",
    libraryFavoriteAdd: "Añadir a favoritos (F)",
    libraryFavoriteRemove: "Quitar de favoritos (F)",
    libraryBatchFavorite: "Favorito",
    libraryBatchUnfavorite: "Quitar favorito",
    libraryDeleteFavoritesConfirm: "Atención: {0} elemento(s) seleccionado(s) están marcados como Favoritos. ¿Eliminar definitivamente?",
    libraryOpenFullscreen: "Abrir en pantalla completa",

    libraryCollections: "Colecciones",
    libraryNewCollection: "Nueva colección",
    libraryCollectionNamePlaceholder: "Nombre de la colección…",
    libraryRenameCollection: "Renombrar colección",
    libraryDeleteCollectionConfirm: "¿Eliminar la colección '{0}'? Los archivos en disco no se borrarán.",
    libraryNoCollections: "Sin colecciones aún",
    libraryAddToCollection: "Añadir a colección",
    libraryRemoveFromCollection: "Quitar de la colección",
    libraryTags: "Etiquetas",
    libraryAddTag: "Añadir etiqueta",
    libraryAddTagPlaceholder: "+ Añadir etiqueta…",
    libraryBatchAddTag: "Etiquetar",
    libraryNotes: "Notas",
    libraryNotesPlaceholder: "Añadir notas personales (buscables)…",
    libraryNotesSaved: "Guardado",
    libraryLayoutGrid: "Cuadrícula uniforme",
    libraryLayoutMasonry: "Diseño Masonry",
    libraryDensitySmall: "Compacto",
    libraryDensityMedium: "Medio",
    libraryDensityLarge: "Grande",
    libraryGroupByDate: "Agrupar por fecha",
    libraryHoverPreview: "Vista previa de vídeo al pasar el ratón",
    libraryDateGroupToday: "Hoy",
    libraryDateGroupYesterday: "Ayer",
    libraryDateGroupThisWeek: "Esta semana",
    libraryDateGroupThisMonth: "Este mes",
    lightboxZoomIn: "Acercar (+)",
    lightboxZoomOut: "Alejar (-)",
    lightboxZoomReset: "Restablecer zoom (0)",
    lightboxPrevFrame: "Fotograma anterior (,)",
    lightboxNextFrame: "Fotograma siguiente (.)",
    lightboxLoop: "Bucle (L)",
    lightboxSpeed: "Velocidad",

    libraryBatchEdit: "Edición por lotes",
    libraryBatchTitle: "Edición por lotes ({0})",
    libraryBatchSummary: "{0} seleccionados · {1} · {2} fav.",
    libraryBatchTagsApplyAll: "Aplicar a todos",
    libraryBatchTagsRemoveAll: "Quitar de todos",
    libraryBatchNotesCount: "{0}/{1} ya tienen notas",
    libraryBatchNotesAppend: "Añadir",
    libraryBatchNotesReplace: "Reemplazar",
    libraryBatchNotesClear: "Borrar notas",
    libraryBatchNotesClearConfirm: "¿Borrar las notas personales de los {0} elementos seleccionados?",
    libraryBatchNotesReplaceWarn: "El modo Reemplazar sobrescribirá las notas existentes en {0} elemento(s).",
    libraryBatchApplyNotes: "Aplicar notas",
    libraryBatchCreateAndAdd: "Nueva colección y añadir…",
    libraryBatchApplied: "Aplicado",

    libraryDateCustom: "Personalizado",
    libraryDateFrom: "Desde",
    libraryDateTo: "Hasta",
    libraryTimelineCalendar: "Calendario",
    libraryTimelineAllDates: "Todas las fechas",
    libraryTimelineNoDates: "Sin elementos con fecha",
    libraryTimelineFilterMonth: "Filtrar mes completo",
    libraryTimelineModeDay: "Día",
    libraryTimelineModeRange: "Rango",
    libraryTimelineRangeHint: "Haz clic en el día inicial y luego en el final",
    libraryTimelinePrevMonth: "Mes activo anterior",
    libraryTimelineNextMonth: "Mes activo siguiente",
    libraryGroupIsolate: "Filtrar este período",
    libraryGroupSelect: "Seleccionar grupo",
    libraryGroupDeselect: "Deseleccionar grupo",
    librarySearchDateHint: "Admite date:AAAA-MM, date:AAAA-MM-DD, after:, before:",

    libraryCompare: "Comparar (A/B)",
    compareTitle: "Comparación A / B",
    compareSideBySide: "Lado a lado",
    compareSplitSlider: "Cortina deslizante",
    compareSwap: "Intercambiar A ↔ B (S)",
    compareOnlyDiffs: "Mostrar solo diferencias",
    compareMetadataDiff: "Diff de metadatos y parámetros",
    compareNoDiffs: "No se encontraron diferencias de metadatos entre A y B.",
    compareField: "Campo",
    comparePlaySync: "Reproducir sincronizados (Espacio)",
    comparePauseSync: "Pausar (Espacio)",
    compareRestartSync: "Reiniciar ambos",
    compareFileSize: "Tamaño",
    compareCreated: "Creado",
    compareWorkflow: "Workflow",
    compareElapsed: "Duración",
    compareCost: "Coste",
    comparePrompt: "Prompt",
    compareExpandedPrompt: "Prompt expandido",
    libraryShowInFolder: "Mostrar en carpeta",
    libraryOpenOutputsFolder: "Abrir carpeta de salidas",
    libraryRename: "Renombrar archivo",
    libraryRenamePlaceholder: "Nuevo nombre…",
    libraryRenameError: "No se pudo renombrar el archivo.",
    libraryExport: "Exportar…",
    exportTitle: "Exportar medios a carpeta",
    exportScope: "Elementos a exportar",
    exportScopeSelected: "Seleccionados ({0})",
    exportScopeFavorites: "Todos los Favoritos ({0})",
    exportScopeCollection: "Colección",
    exportDestLabel: "Carpeta de destino",
    exportDestPlaceholder: "Elige o escribe la ruta de destino…",
    exportBrowse: "Examinar…",
    exportIncludeMeta: "Copiar también archivos .meta.json",
    exportConflictLabel: "Si el archivo ya existe",
    exportConflictSkip: "Omitir existentes",
    exportConflictRename: "Renombrar (_1, _2)",
    exportStart: "Exportar archivos",
    exportRunning: "Exportando…",
    exportDone: "Exportados {0} archivo(s) ({1}){2}.",
    exportOpenDest: "Abrir carpeta",
    storageCleanupPreserveFavorites: "Conservar Favoritos ({0} elementos · {1})",
    storageCleanupPreserveFavoritesHint: "Conserva los archivos favoritos, sus etiquetas/notas/colecciones y el historial de trabajos asociado, eliminando todo lo demás.",
    storageCleanupFavoritesBadge: "{0} favorito(s) protegidos ({1})",
    storageCleanupPreservedDone: " {0} favorito(s) conservados.",
    libraryCleanupPreset: "Limpieza: no fav. +30d",
    libraryExcludeFavoritesChip: "Solo no favoritos",

    modeEditor: "Editor de video",
    modeStudio: "Workflow Studio",
    studioEditMeta: "Editar en Studio (.meta)",
    studioCloneToCustom: "Clonar a Custom",
    studioTabCustom: "Custom",
    studioTabClone: "Clonar RunPod",
    studioTabComfy: "Comfy.org",
    studioTabImport: "Importar JSON",
    studioSave: "Guardar",
    studioSaveAndRun: "Guardar y Abrir",
    studioSync: "Sincronizar de Comfy.org",
    studioDelete: "Eliminar",
    studioDeleteRemoteConfirm: "Eliminar también el workflow remoto en Comfy.org",
    studioNodesTitle: "Nodos del Grafo",
    studioParamsTitle: "Formulario y Parámetros (.meta)",
    studioPreviewTitle: "Vista Previa",
    studioJsonMode: "JSON",
    studioVisualMode: "Visual",
    studioNoSelection: "Selecciona un workflow custom, clona uno de RunPod, descarga de Comfy.org o importa un JSON API.",
    studioDownloadAndEdit: "Descargar y Editar",
    studioImportedBadge: "Importado",
    studioDropJsonHint: "Arrastra un JSON API de ComfyUI aquí o haz clic para elegir",
    studioWidgetLabel: "Control Visual",
    studioRoleLabel: "Rol",
    studioRoleNone: "Ninguno (campo simple)",
    studioRolePrimaryPrompt: "Prompt principal",
    studioRolePromptModifier: "Modificador de prompt",
    studioRoleRandomSeed: "Seed aleatoria (-1)",
    studioRoleEnhancerToggle: "Interruptor de enhancer",
    studioRoleBypassToggle: "Interruptor de bypass",
    studioRoleMediaImage: "Entrada de imagen",
    studioRoleMediaVideo: "Entrada de video",
    studioRoleMediaAudio: "Entrada de audio",
    studioRoleResolutionSplit: "División de resolución",
    studioTargetReadonly: "Target (solo lectura)",
    studioChangeBinding: "Cambiar vínculo…",
    studioKeyDuplicate: "Esta clave ya la usa otro campo.",
    studioKeyIdLabel: "Clave (ID único)",
    studioSectionLabel: "Sección",
    studioSetPrimaryPrompt: "Fijar como Prompt principal",
    studioPrimaryPromptBadge: "Prompt Principal",
    studioSearchOptionsPlaceholder: "Buscar opciones…",
    studioWildcardPrefix: "Prefijo wildcard",
    studioMaxImages: "Máx. imágenes",
    studioImageTargets: "Ranuras de imagen destino (ordenadas)",
    studioAddImageTarget: "+ Añadir destino LoadImage…",
    studioAutoBindImages: "Auto-vincular LoadImage conectados",
    studioConsolidateImages: "Consolidar en 1 campo multi-imagen",
    studioUnusedNode: "sin uso",
    studioSlotLabel: "Ranura",
    studioUnsavedBadge: "Sin guardar",
    studioRevert: "Revertir",
    studioRevertTitle: "¿Revertir los cambios sin guardar?",
    studioRevertDesc: "Se descartarán todos los cambios sin guardar de este workflow y se restaurará el último estado guardado.",
    studioRevertConfirm: "Revertir cambios",
    studioUnsavedLeaveTitle: "Cambios sin guardar",
    studioUnsavedLeaveDesc: "Tienes cambios sin guardar en este workflow. ¿Qué te gustaría hacer?",
    studioSaveAndContinue: "Guardar cambios",
    studioDiscardChanges: "Descartar cambios",
    studioKeepEditing: "Seguir editando",
    studioUndo: "Deshacer",
    studioRedo: "Rehacer",
    studioRecoveryFound: "Borrador sin guardar encontrado a las",
    studioRecoveryRestore: "Recuperar",
    studioRecoveryDismiss: "Descartar",
    studioParentToggle: "Toggle padre (opcional)",
    studioAdvancedParam: "Avanzado (key / target / cast / splits)",
    studioPrependPrompt: "Anteponer al prompt principal",
    studioCastType: "Convertir valor",
    studioSplits: "Dividir WxH en destinos (separados por coma)",
    studioAddParam: "+ Añadir parámetro",
    studioAddPromptModifier: "Modificador de Prompt (Estilo / Cámara)",
    studioAddResolutionSplit: "Selector de Resolución (split WxH)",
    studioAddCustomParam: "Parámetro Personalizado",
    studioBypassGroups: "Grupos Bypass (toggles opcionales)",
    studioAddBypassGroup: "Añadir grupo",
    studioCreateBypassToggle: "Añadir toggle",
    studioMoreWorkflowMeta: "Más opciones (tags, orden, endpoint)",
    studioDragToReorder: "Arrastrar para reordenar",
    studioStandardKeys: "Claves estándar",
    studioValidate: "Validar",
    studioValidationPassed: "Workflow válido — no se encontraron problemas",
    studioValidationErrors: "errores",
    studioValidationWarnings: "advertencias",
    studioValidationInfos: "sugerencias",
    studioAutoFix: "Corregir",
    studioAutoFixAll: "Corregir todo",
    studioJumpToCard: "Ir al campo",
    studioSaveAnyway: "Guardar de todos modos",
    studioReviewIssues: "Revisar y corregir",
    studioSaveValidationTitle: "Problemas encontrados antes de guardar",
    studioSeedRandomHint: "Usa -1 para un seed aleatorio en cada ejecución",
    editorTitle: "Editor de Video",
    editorSources: "Clips seleccionados",
    editorAddFromOutputs: "Añadir desde Salidas",
    editorAddAllFull: "Añadir todos a la línea",
    editorEmptyTitle: "No hay videos en el editor",
    editorEmptyHint: "Selecciona uno o más videos en Salidas (selección múltiple o inspector) para recortarlos y unirlos aquí.",
    editorGoToOutputs: "Explorar Salidas",
    editorTrimIn: "Inicio",
    editorTrimOut: "Fin",
    editorSetIn: "Marcar Inicio (I)",
    editorSetOut: "Marcar Fin (O)",
    editorResetTrim: "Restablecer corte",
    editorPlaySelection: "Repetir selección",
    editorStepBack: "Retroceder 1 cuadro (←)",
    editorStepForward: "Avanzar 1 cuadro (→)",
    editorSelectedDuration: "Selección",
    editorAddCutToTimeline: "Añadir corte a la secuencia",
    editorAddFullToTimeline: "Añadir completo",
    editorUpdateSegment: "Actualizar segmento",
    editorCancelEditSegment: "Cancelar edición",
    editorMuteSegment: "Silenciar audio",
    editorTimelineTitle: "Secuencia de unión",
    editorTimelineEmpty: "Previsualiza un clip arriba, marca Inicio / Fin (opcional) y añade segmentos.",
    editorTimelineTotal: "{0} segmento(s) · Total {1}",
    editorClearTimeline: "Limpiar secuencia",
    editorExportTitle: "Exportar Video",
    editorFilename: "Nombre del archivo",
    editorSaveToOutputs: "Guardar en Salidas",
    editorSubfolder: "Subcarpeta en Salidas",
    editorDownloadFile: "Descargar desde app/navegador",
    editorDestinationRequired: "Activa 'Guardar en Salidas' o 'Descargar' para exportar.",
    editorModeLabel: "Modo de procesamiento",
    editorModeReencode: "Normalizado (preciso al cuadro)",
    editorModeCopy: "Copia directa rápida (si es compatible)",
    editorFormatLabel: "Formato",
    editorQualityLabel: "Calidad",
    editorQualityHigh: "Alta",
    editorQualityBalanced: "Equilibrada",
    editorQualityCompact: "Compacta",
    editorResolutionLabel: "Resolución",
    editorResolutionAuto: "Auto (máxima)",
    editorResolutionFirst: "Igual al primer clip",
    editorFitLabel: "Ajuste de proporción",
    editorFitContain: "Ajustar (barras negras)",
    editorFitCover: "Rellenar (recorte central)",
    editorIncludeAudio: "Incluir pistas de audio",
    editorExportBtn: "Procesar y Exportar",
    editorRendering: "Procesando…",
    editorRenderDone: "¡Video procesado con éxito!",
    editorRenderCancelled: "Procesamiento cancelado.",
    editorOpenInOutputs: "Ver en Salidas",
    editorExportToFolder: "Exportar a carpeta…",
    editorRevealFile: "Mostrar en carpeta",
    editorDuplicateSegment: "Duplicar segmento",
    editorMoveLeft: "Mover antes",
    editorMoveRight: "Mover después",
    editorRemoveSource: "Quitar de fuentes",
    editorNoAudioTrack: "Sin audio",
    libraryEditVideos: "Cortar / Unir ({0})",
    libraryEditVideo: "Cortar / Editar video",
    libraryEditVideosTooltip: "Abrir los videos seleccionados en el Editor de Video",
    editorModeTrimClip: "Recortar Clip",
    editorModeSequencePreview: "Vista Previa Montada",
    editorPreviewSequenceBtn: "Previsualizar Secuencia",
    editorSequenceSegmentCounter: "Segmento {0} / {1}",
    editorSequenceLoop: "Repetir secuencia",
    editorSequenceRestart: "Reiniciar",
    editorSequencePrev: "Segmento anterior",
    editorSequenceNext: "Segmento siguiente",
    editorDragToReorder: "Arrastra para reordenar",
    editorEditSegmentCut: "Editar corte",
    editorSaveProject: "Guardar Proyecto",
    editorSaveProjectTitle: "Guardar proyecto del Editor",
    editorProjectNamePlaceholder: "Nombre del proyecto…",
    editorProjectSaved: "Proyecto guardado",
    editorOpenProject: "Abrir Proyecto",
    editorExportProjectFile: "Exportar .iviaiproj.json",
    editorImportProjectFile: "Importar .iviaiproj.json",
    editorAutosaveBanner: "Hay una sesión autoguardada disponible ({0} segmento(s) · {1}).",
    editorAutosaveRestored: "Restaurar autoguardado",
    editorAutosaveSavedAt: "Autoguardado",
    editorProjectsTabDrafts: "Borradores guardados ({0})",
    editorProjectsTabOutputs: "Videos exportados (.iviaiproj.json) ({0})",
    editorProjectsEmptyDrafts: "No hay borradores guardados todavía.",
    editorProjectsEmptyOutputs: "No se encontraron videos exportados con archivo .iviaiproj.json.",
    editorProjectsAutosaveLabel: "Último autoguardado",
    editorProjectsMissingBadge: "{0} clip(s) faltante(s)",
    editorProjectsMissingWarning: "Faltan algunos clips originales de este proyecto en Salidas y se omitieron: {0}",
    editorRestoreFromMeta: "Restaurar proyecto en el Editor",
    editorDownloadProjectFile: "Descargar .iviaiproj.json",
    editorProjectFileSavedHint: "Archivo de proyecto guardado: {0}",
    editorConfirmRestoreTitle: "El Editor ya tiene un proyecto abierto",
    editorConfirmRestoreBody: "¿Cargar '{0}' ({1} segmento(s) · {2}) reemplazando el proyecto actual o añadiéndolo a la secuencia?",
    editorConfirmReplace: "Reemplazar proyecto actual",
    editorConfirmAppend: "Añadir a la secuencia",
    editorProjectDeleteConfirm: "¿Eliminar el proyecto guardado '{0}'?",
    editorImportInvalidFile: "No se pudo importar el proyecto: archivo .iviaiproj.json no válido.",
    editorUndo: "Deshacer (Ctrl+Z)",
    editorRedo: "Rehacer (Ctrl+Y)",
    editorSegmentEffectsTitle: "Efectos del Segmento #{0}",
    editorEffectsBtn: "Velocidad, Dirección y Audio",
    editorResetEffects: "Restablecer efectos",
    editorSpeedLabel: "Velocidad",
    editorDirectionLabel: "Dirección",
    editorDirNormal: "Normal",
    editorDirReverse: "Reversa",
    editorDirBoomerang: "Boomerang",
    editorReverseLimitHint: "Máx. {0}s para Reversa / Boomerang",
    editorVolumeLabel: "Volumen",
    editorFadeInLabel: "Fade In",
    editorFadeOutLabel: "Fade Out",
    editorTransitionLabel: "Transición",
    editorTransNone: "Corte (Ninguna)",
    editorTransFade: "Crossfade",
    editorTransFadeBlack: "Fundido a Negro",
    editorTransWipeLeft: "Barrido Izquierda",
    editorTransWipeRight: "Barrido Derecha",
    editorTransSlideLeft: "Deslizar Izquierda",
    editorTransDissolve: "Disolver",
    editorTransitionDuration: "Duración",
    editorTransitionClamped: "Duración efectiva ajustada a {0}s",
    editorApplyTransitionAll: "Aplicar a todos los cortes",
    editorPreviewReverseNotice: "Reversa / Boomerang se reproduce hacia adelante en la vista previa — se aplica al renderizar",
    editorPreviewVolBoostNotice: "Aumento de volumen >100% aplicado al renderizar",
    editorBadgeFade: "Fade",
    editorJumpLastFrame: "Ir al último fotograma (Fin)",
    editorCaptureFrame: "Capturar Frame",
    editorCaptureSaveFrames: "Guardar PNG en Salidas (frames/)",
    editorCaptureUseWorkflow: "Usar como Entrada del Workflow",
    editorCaptureCopy: "Copiar Frame al Portapapeles",
    editorCaptureDownload: "Descargar PNG",
    editorFrameSavedToast: "Frame guardado en Salidas: {0}",
    editorFrameCopiedToast: "Frame copiado al portapapeles",
    editorFrameCopyFailed: "No se pudo copiar el frame al portapapeles",
    editorSplitAtPlayhead: "Dividir",
    editorSplitHint: "Dividir segmento en el cabezal actual",
    editorSplitToast: "Dividido en {0}",
    editorUseVideoInWorkflow: "Usar en Workflow",
    editorNoWorkflowInputSlot: "El workflow activo no tiene una entrada compatible para este archivo.",
    editorWorkflowNoImageSlot: "El workflow activo no tiene entrada de imagen",
    editorAddImageBtn: "Añadir Imagen",
    editorPickImageTitle: "Añadir Tarjeta de Imagen desde Salidas",
    editorNoImagesFound: "No se encontraron imágenes en Salidas.",
    editorImageDurationLabel: "Duración (s)",
    editorAddImageToTimeline: "Añadir Imagen a la Secuencia",
    editorKenBurnsLabel: "Movimiento (Ken Burns)",
    editorKbNone: "Estática",
    editorKbZoomIn: "Acercar (Zoom In)",
    editorKbZoomOut: "Alejar (Zoom Out)",
    editorKbPanLeft: "Paneo Izquierda",
    editorKbPanRight: "Paneo Derecha",
    editorTextOverlayLabel: "Texto / Subtítulo",
    editorTextPlaceholder: "Escribe el subtítulo o título…",
    editorTextTop: "Arriba",
    editorTextCenter: "Centro",
    editorTextBottom: "Abajo",
    editorTextSize: "Tamaño",
    editorTextBoxOpacity: "Fondo",
    editorTextClear: "Borrar texto",
    editorAudioTrackTitle: "Pista de Audio Externa",
    editorAudioPickOutputs: "Elegir de Salidas",
    editorAudioUpload: "Subir Audio",
    editorAudioNoFiles: "No se encontraron archivos de audio en Salidas.",
    editorAudioDuckingLabel: "Audio Video",
    editorAudioOffsetLabel: "Inicio (s)",
    editorAudioLoopLabel: "Repetir audio",
    editorAudioDisabledGifHint: "El audio externo está desactivado para GIF/WebP.",
    editorHwAccelLabel: "Codificador",
    editorHwAuto: "Auto (GPU si disponible)",
    editorHwCpu: "CPU (libx264)",
    editorAnimatedNoAudioHint: "GIF y WebP son formatos animados sin audio.",
    editorImageBadge: "IMG",
    ctxUseAudioInEditor: "Usar como Pista de Audio en Editor",
    editorAudioAddedToast: "Pista de audio aplicada en el Editor: {0}",

    librarySortLongest: "Mayor duración",
    librarySortShortest: "Menor duración",
    cardInEditor: "En el Editor",
    cardAddToEditor: "Añadir al Editor de Vídeo",
    cardAlreadyInEditor: "Ya en el Editor de Vídeo",
    cardEditableProject: "Proyecto .iviaiproj.json editable",
    cardHasAudio: "Contiene audio",
    editorAddedToast: "Añadidos {0} vídeo(s) al Editor de Vídeo",
    editorOpenNow: "Abrir Editor",
    ctxAddToEditor: "Añadir al Editor de Vídeo",
    ctxOpenInEditor: "Abrir en el Editor de Vídeo",
    ctxCompareWithSelected: "Comparar A/B con seleccionado",
    ctxCopyPrompt: "Copiar prompt",
    ctxCopyExpandedPrompt: "Copiar prompt expandido",
    ctxCopyParams: "Copiar parámetros (JSON)",
    ctxCopyPath: "Copiar ruta del archivo",
    ctxCopyImage: "Copiar imagen",
    ctxPathCopied: "Ruta copiada al portapapeles",
    ctxImageCopied: "Imagen copiada al portapapeles",
    ctxFilterWorkflow: "Filtrar por este workflow",
    ctxFilterDay: "Filtrar por este día",
    ctxCollections: "Colecciones",
    ctxLoadingMeta: "Cargando metadatos…",
    ctxBatchHeader: "{0} elementos seleccionados",
    ctxBatchAddToEditor: "Añadir {0} vídeo(s) al Editor",
    ctxBatchOpenInEditor: "Abrir {0} vídeo(s) en el Editor",
    wildcardsManager: "Gestor de Wildcards",
    wildcardsManageBtn: "Gestionar",
    wildcardsSaveSelection: "Guardar como wildcard",
    wildcardsSearchPlaceholder: "Buscar clave…",
    wildcardsSearchContent: "Buscar en valores",
    wildcardsFilterAll: "Todas",
    wildcardsFilterCustom: "Propias",
    wildcardsFilterOverrides: "Overrides",
    wildcardsFilterGarage: "Garage",
    wildcardsFilterWorkflow: "Workflow",
    wildcardsNew: "Nueva",
    wildcardsImport: "Importar",
    wildcardsExport: "Exportar",
    wildcardsInsertPrompt: "Insertar en prompt",
    wildcardsCopyToken: "Copiar token",
    wildcardsTokenCopied: "Copiado",
    wildcardsCustomizeOverride: "Personalizar (Override)",
    wildcardsCloneCustom: "Clonar",
    wildcardsRestoreDefault: "Restaurar Garage",
    wildcardsRename: "Renombrar",
    wildcardsDelete: "Eliminar",
    wildcardsModeVisual: "Visual",
    wildcardsModeCode: "Código (YAML/TXT)",
    wildcardsGarageNotice: "Sincronizada desde ComfyUI-Garage (solo lectura). Pulsa Personalizar para crear un override seguro.",
    wildcardsOverrideNotice: "Sobrescribiendo Garage ({0} elementos). Restaurar elimina tu override y vuelve al valor de Garage.",
    wildcardsAddItem: "Añadir elemento",
    wildcardsPasteList: "Pegar lista",
    wildcardsPastePlaceholder: "Pega un elemento por línea…",
    wildcardsPasteApply: "Añadir líneas",
    wildcardsDeduplicate: "Deduplicar",
    wildcardsSortAZ: "Ordenar A–Z",
    wildcardsAiGenerate: "Generar con IA",
    wildcardsFilterItems: "Filtrar elementos…",
    wildcardsUnsaved: "Cambios sin guardar",
    wildcardsDiscard: "Descartar",
    wildcardsSave: "Guardar",
    wildcardsSaved: "Guardado",
    wildcardsPlaygroundTitle: "Playground en vivo",
    wildcardsPlaygroundTemplate: "Plantilla de prueba",
    wildcardsPlaygroundCount: "Muestras",
    wildcardsPlaygroundSeed: "Seed (auto)",
    wildcardsPlaygroundReroll: "Probar",
    wildcardsPlaygroundUnresolved: "Sin resolver:",
    wildcardsPlaygroundDirtyHint: "Probando versión guardada — guarda los cambios para previsualizarlos",
    wildcardsUsedBy: "Usado por",
    wildcardsUsedByNone: "Sin referencias encontradas",
    wildcardsNoSelection: "Selecciona un wildcard del árbol o crea uno nuevo.",
    wildcardsCreateTitle: "Crear nuevo wildcard",
    wildcardsKeyLabel: "Clave del wildcard (ej. custom/lighting/neon)",
    wildcardsCreateBtn: "Crear",
    wildcardsConfirmDiscard: "¿Descartar cambios sin guardar?",
    wildcardsConfirmDelete: "¿Eliminar wildcard propio __{0}__?",
    wildcardsConfirmRestore: "¿Eliminar tu override de __{0}__ y restaurar Garage?",
    wildcardsAiTitle: "Generador IA de Wildcards",
    wildcardsAiPromptPlaceholder: "Describe qué entradas generar (ej. callejones neón nocturnos)…",
    wildcardsAiCount: "Cantidad",
    wildcardsAiUseSyntax: "Usar sintaxis {a|b}",
    wildcardsAiRun: "Generar",
    wildcardsAiAddSelected: "Añadir {0} seleccionados",
    wildcardsAiNeedLlm: "Configura un LLM en Ajustes → Prompt Assist para usar la generación por IA.",
    wildcardsAiOpenSettings: "Abrir Ajustes LLM",
    wildcardsImportTitle: "Importar / Exportar Wildcards",
    wildcardsImportChooseFile: "Elegir archivo .yaml / .txt",
    wildcardsImportNamespace: "Namespace destino",
    wildcardsImportConflict: "En conflicto de clave",
    wildcardsConflictRename: "Renombrar (mantener ambos)",
    wildcardsConflictSkip: "Omitir existentes",
    wildcardsConflictOverwrite: "Sobrescribir",
    wildcardsImportPrefixYaml: "Prefijar claves YAML con el namespace",
    wildcardsImportRun: "Importar",
    wildcardsExportScope: "Alcance",
    wildcardsExportAllUser: "Todos los wildcards propios",
    wildcardsExportSelectedKey: "Clave seleccionada",
    wildcardsExportFormat: "Formato",
    wildcardsExportDownload: "Descargar archivo",
    wildcardsExpandAll: "Expandir todo",
    wildcardsCollapseAll: "Contraer todo",
    wildcardsFolderToggleHint: "Clic o doble clic para expandir/contraer",
  },

  pt: {
    appName: "IVIai Studio",
    tagline: "Central de workflows ComfyUI",
    language: "Idioma",

    execute: "Executar",
    outputsTitle: "Saídas",
    hideOutputs: "Ocultar saídas",
    showOutputs: "Mostrar saídas",
    zoomIn: "Aumentar zoom",
    zoomOut: "Diminuir zoom",
    zoomReset: "Restaurar zoom (100%)",
    settingsTabAbout: "Sobre e Licença",
    aboutSectionTitle: "Licença e Atribuição",
    aboutDerivedFrom: "Derivado de ForgeHub (c) 2025 huchukato",
    aboutLicenseSummary: "Distribuído sob Business Source License 1.1 (BSL 1.1), com transição para Apache License 2.0 após 24 meses do primeiro lançamento público de cada versão.",
    aboutLicenseTab: "LICENSE (BSL 1.1)",
    aboutNoticeTab: "NOTICE",
    aboutCopy: "Copiar",
    aboutCopied: "Copiado",
    aboutStatusTitle: "Ver licença e notas legais",
    outputsHiddenNotice: "Mídias de saída ocultas",
    filter_all: "Tudo",
    filter_image: "Imagens",
    filter_video: "Vídeos",
    filter_audio: "Áudio",
    promptAssist: "Assistente de prompt",
    workflowDoc: "Guia",
    workflowDocTitle: "Guia do Workflow",
    workflowDocPin: "Fixar painel lateral",
    workflowDocUnpin: "Desafixar painel",
    workflowDocToc: "Sumário",
    workflowDocCopy: "Copiar",
    workflowDocCopied: "Copiado",
    workflowDocInsertPrompt: "Inserir no Prompt",
    workflowDocApplyPreset: "Aplicar Receita",
    workflowDocPresetApplied: "Aplicada!",
    workflowDocLoading: "Carregando guia...",
    workflowDocEmpty: "Nenhuma documentação disponível para este workflow.",
    collapseSidebar: "Ocultar painel de workflows",
    expandSidebar: "Mostrar painel de workflows",
    settings: "Configurações",
    library: "Biblioteca",
    jobsGenerating: "gerando",
    jobsQueued: "na fila / cold start",
    jobsDownloading: "baixando",
    jobsHistory: "Histórico de jobs",
    jobsActive: "Ativos",
    jobsCancelAll: "Cancelar todos",
    jobsAll: "Todos",
    jobsSuccess: "Sucesso",
    jobsError: "Falha",
    jobsCancelled: "Cancelados",
    jobsSearch: "Buscar prompt, modelo ou erro…",
    jobsEmpty: "Nenhuma execução registrada ainda.",
    importToForm: "Importar para o formulário",
    usePromptOnly: "Usar apenas o prompt",
    openFullHistory: "Abrir histórico completo",
    fileRemoved: "Arquivo removido",
    downloadSize: "Download",
    execTime: "Execução",
    queueTime: "Fila",
    batchQueueTime: "Fila batch",
    downloadTime: "DL",
    totalTime: "Total",
    parametersLabel: "Parâmetros",
    missingInputsNotice: "Parâmetros importados, mas alguns arquivos de entrada anteriores não estão mais no disco: {0}",
    workflowMissingNotice: "O workflow '{0}' não está mais disponível no catálogo.",
    resetDefaults: "Restaurar padrões",
    resetDefaultsTitle: "Restaurar os parâmetros deste workflow para os valores padrão",
    stop: "Parar",
    loadingWorkflows: "Carregando workflows…",
    outputsEmpty: "As mídias geradas\naparecerão aqui",

    searchWorkflows: "Buscar workflows…",
    noWorkflows: "Nenhum workflow nesta categoria.",
    favoritesOnly: "Somente favoritos",
    addFavorite: "Adicionar aos favoritos",
    removeFavorite: "Remover dos favoritos",
    noFavoriteWorkflows: "Nenhum workflow favorito ainda.",
    showAllWorkflows: "Mostrar todos os workflows",
    workflowsSection: "Workflows",
    favoritesOnlyDefaultLabel: "Mostrar apenas workflows favoritos por padrão",
    favoritesOnlyDefaultHint: "Define o estado inicial da caixa 'Somente favoritos' na barra lateral esquerda ao abrir o IVIai Studio.",
    filterAll: "Todos",
    filterV2: "V2",
    filterV1: "V1",
    hideMigratedV1: "Ocultar V1 migrados para V2",
    ephemeralV2Notice: "Workflow V1 — será executado via transpilação V2 efêmera neste worker apenas-V2.",
    categories: { agent: "Agente", video: "Vídeo", image: "Imagem", audio: "Áudio", other: "Outro" },

    secPrompt: "Prompt",
    secEnhancer: "Aprimorador (QwenVL)",
    secGeneration: "Geração",
    secPost: "Pós-processamento",
    secAdvanced: "Avançado",
    sizeAutoHint: "Segue automaticamente a proporção da imagem de entrada",
    postPassthrough: "Desligado",
    qualityCompact: "Compacta (60)",
    qualityStandard: "Padrão (75)",
    qualityHigh: "Alta (90)",
    secParameters: "Parâmetros",
    enhancerBadge: "o prompt passa pelo QwenVL-Mod",
    enhancerPreviewBtn: "Aprimorar",
    enhancerPreviewing: "Aprimorando…",
    enhancerAutoDisabledNote: "O QwenVL do worker foi desligado automaticamente após usar o Aprimorar manual para evitar duplo aprimoramento — religue se desejar.",
    enhancerCancel: "Cancelar",
    enhancerRunningStatus: "Aprimorando prompt… ({0}s)",
    enhancerReadyTitle: "Sugestão pronta",
    enhancerConflictWarning: "Você editou o prompt enquanto o aprimorador rodava.",
    enhancerOriginalLabel: "Original enviado",
    enhancerSuggestedLabel: "Sugestão aprimorada (editável)",
    enhancerApplyBtn: "Aplicar",
    enhancerAppendBtn: "Anexar ao final",
    enhancerRetryBtn: "Tentar novamente",
    enhancerDiscardBtn: "Descartar",
    enhancerRestoreOriginalBtn: "Restaurar original",
    enhancerViewOriginalBtn: "Ver original",
    enhancerHideOriginalBtn: "Ocultar original",
    enhancerRestoredOriginalLabel: "Original antes do aprimoramento",
    enhancerPendingBannerRunning: "Aprimoramento de prompt em andamento ({0}s)…",
    enhancerPendingBannerReady: "Sugestão de aprimoramento pronta para revisão",
    enhancerExecuteRunningConfirm: "Há um aprimoramento de prompt em andamento. Deseja executar o job com o prompt atual mesmo assim?",
    enhancerExecuteReadyConfirm: "Há uma sugestão de aprimoramento pronta que ainda não foi aplicada. Deseja executar com o prompt atual mesmo assim?",
    translatorAutoBackTranslate: "Conferir no idioma nativo",
    translatorAutoBackTranslateTitle: "Traduz automaticamente o prompt em inglês aprimorado de volta para o seu idioma nativo para conferência",
    seedModeAuto: "Auto",
    seedModeFixed: "Fixo",
    seedModeAutoTitle: "Sortear automaticamente após cada execução (e a cada item do lote)",
    seedModeFixedTitle: "Seed fixo (mantém o mesmo valor entre execuções)",
    seedRollNowTitle: "Sortear um novo seed agora",
    seedUseImportedOriginal: "Usar seed original do trabalho ({0})",
    seedAutoTag: "auto",
    enhancerSendImages: "Enviar imagens de referência para o LLM (Visão)",
    enhancerSendImagesHint: "Anexa imagens de entrada ao aprimorar prompts I2V/Edit; usa apenas texto se o modelo não suportar visão.",
    storyboardVisualBtn: "Storyboard",
    storyboardRawTextBtn: "Texto bruto",
    storyboardTitle: "Storyboard",
    storyboardTitleLtx: "Storyboard LTX",
    storyboardSceneSingular: "cena",
    storyboardScenePlural: "cenas",
    storyboardEach: "cada",
    storyboardAuto: "auto",
    storyboardAddScene: "Adicionar cena",
    storyboardSceneBadge: "Cena",
    storyboardScenePlaceholder: "Descreva a cena #{0}...",
    storyboardDurationTitle: "Duração da cena em segundos (vazio = divisão igual)",
    storyboardMoveUp: "Mover para cima",
    storyboardMoveDown: "Mover para baixo",
    storyboardRemoveScene: "Remover cena",
    storyboardReplaceKeyframe: "Substituir keyframe do disco",
    storyboardUploadKeyframe: "Enviar keyframe do disco",
    storyboardPickKeyframe: "Escolher imagem ou frame de Outputs",
    storyboardClearKeyframe: "Remover keyframe",
    storyboardEnhanceAllBtn: "Aprimorar storyboard",
    storyboardEnhanceSceneBtn: "Aprimorar cena",
    storyboardEnhanceAllRunning: "Aprimorando storyboard completo… ({0}s)",
    storyboardAllReadyTitle: "Sugestão de storyboard pronta",
    storyboardAllApplyBtn: "Aplicar tudo",
    storyboardRestoreAllBtn: "Restaurar storyboard original",
    translatorBtn: "Traduzir",
    translatorTitle: "Tradutor de Prompts",
    balancesRefreshTitle: "Atualizar saldos",
    balanceRunpodTooltip: "Saldo RunPod ({0}) — clique para atualizar",
    balanceComfyPortalTooltip: "Créditos Comfy.org indisponíveis via API — abrir platform.comfy.org",
    balanceComfyCreditsTooltip: "Créditos Comfy.org — clique para atualizar",
    balanceGTranslateTooltip: "Franquia mensal Google Cloud Translate (contagem local): {0} / 500.000 caracteres usados",
    balanceGTranslateOverTooltip: "Estimativa mensal Google Cloud Translate (contagem local): {0} caracteres (~${1})",
    balanceUnavailable: "Indisponível",
    translatorSectionTitle: "Tradutor de Prompts",
    translatorNativeLang: "Idioma nativo",
    translatorNativeAuto: "Automático (S.O.: {0})",
    translatorProvider: "Motor de tradução",
    translatorProviderGoogleFree: "Google Tradutor (Gratuito)",
    translatorProviderGoogleCloud: "Google Cloud Translation API",
    translatorProviderGemini: "Google Gemini (AI Studio)",
    translatorProviderLlm: "IVIai Studio LLM",
    translatorGoogleCloudKey: "API Key do Google Cloud",
    translatorGoogleCloudMonthlyChars: "Uso mensal: {0} / 500.000 caracteres",
    translatorGeminiKey: "API Key do Gemini",
    translatorGeminiModel: "Modelo Gemini",
    translatorGeminiModelsRefresh: "Buscar modelos",
    translatorGeminiModelCustom: "Personalizado / manual...",
    translatorGeminiModelsLoading: "Carregando modelos...",
    translatorLlmStatusOk: "LLM configurado",
    translatorLlmStatusMissing: "LLM não configurado",
    translatorOpenLlmSettings: "Configurar LLM",
    translatorTestBtn: "Testar tradução",
    translatorTesting: "Testando…",
    translatorTestOk: "OK: {0}",
    translatorAutoTranslate: "Auto-traduzir",
    translatorTranslateNow: "Traduzir agora",
    translatorApplyBtn: "Aplicar ao Prompt",
    translatorRevertBtn: "Reverter",
    translatorTranslating: "Traduzindo…",
    translatorSynced: "Sincronizado",
    translatorPaused: "Pausado",
    translatorDivergenceBanner: "O prompt em inglês foi modificado externamente.",
    translatorDivergenceUpdateNative: "Atualizar texto nativo",
    translatorDivergenceKeepNative: "Manter texto anterior",
    translatorFallbackGoogleFree: "Usar Google Tradutor (Gratuito) agora",
    translatorVisualContext: "Usar imagem selecionada como contexto visual",
    translatorDirNativeToEn: "Traduzir {0} → English",
    translatorDirEnToNative: "Traduzir English → {0}",
    translatorSaveDefault: "Salvar como padrão",
    translatorSavedDefault: "Salvo",
    translatorPlaygroundTitle: "Playground de tradução",
    translatorPlaygroundClear: "Limpar",
    translatorPlaygroundInsert: "Inserir no principal",
    translatorPlaygroundCollapse: "Recolher playground",
    translatorPlaygroundExpand: "Expandir playground",
    translatorMediaPanelTitle: "Mídias de Entrada do Job",
    translatorMediaEmpty: "Arraste imagens/vídeos aqui ou importe dos Outputs",
    translatorFromOutputs: "Dos Outputs",
    translatorUploadMedia: "Enviar",
    translatorDescribeImage: "Descrever (QwenVL)",
    translatorDescribingImage: "Descrevendo…",
    translatorDescribeImageTooltip: "Extrair descritivo em inglês da imagem selecionada via Qwen3.8-27B-Heretic e complementar o prompt em inglês",
    translatorInsertRef: "Inserir ref.",
    translatorNativePromptLabel: "Prompt nativo ({0})",
    translatorFloatMode: "Painel flutuante",
    translatorModalMode: "Modo modal",
    history: "Histórico",
    historyLoading: "Carregando…",
    historyEmpty: "Nenhum prompt incorporado nas saídas ainda",
    noPrompt: "(sem prompt)",
    promptTrace: "Rastreamento do prompt",
    traceFills: "preenche após a geração",
    traceBody: "Prompts expandidos por wildcards e pelo QwenVL aparecem aqui.",
    uploadVideo: "Enviar vídeo",
    changeVideo: "Alterar",
    uploadAudio: "Enviar áudio",
    changeAudio: "Alterar",
    noParams: "Nenhum parâmetro declarado no .meta.json deste workflow.",

    selectMultiple: "Selecionar vários",
    exitSelection: "Sair da seleção",
    selectAll: "Selecionar tudo",
    deselectAll: "Desmarcar tudo",
    downloadZip: "Baixar ZIP",
    download: "Baixar",
    cancel: "Cancelar",
    delete: "Excluir",
    deleting: "Excluindo…",
    useAsInput: "Usar como imagem de entrada",
    outputsEmptyLib: "As saídas geradas aparecerão aqui.",
    previous: "Anterior (←)",
    next: "Próximo (→)",
    capturing: "Capturando…",
    setCurrentFrame: "Definir quadro atual",
    setLastFrame: "Usar último quadro como referência",
    useAsRef: "Usar como referência",
    uploadFromDisk: "Disco",
    pickFromOutputs: "Outputs",
    pickFromOutputsTitle: "Selecionar imagem ou frame de vídeo dos Outputs",
    pickMediaFromOutputsTitle: "Selecionar dos Outputs",
    pickerBannerTitle: "Selecionando para: {0}",
    pickerBannerImageHint: "Clique em uma imagem para selecionar ou abra um vídeo para capturar um frame",
    pickerBannerMediaHint: "Clique em um item para selecioná-lo para este campo",
    pickerCancel: "Cancelar seleção",
    pickerCaptureFrameBadge: "Capturar frame",
    pickerContinueTitle: "Continuar selecionando imagens?",
    pickerContinueBody: "Adicionado em {0} ({1}/{2}). Ainda há {3} espaço(s) disponível(is). Deseja continuar selecionando dos Outputs ou concluir e voltar?",
    pickerContinueAction: "Continuar selecionando",
    pickerFinishAction: "Concluir e voltar",
    useAsInputChooseTarget: "Enviar para campo de entrada",
    useAsInputAddedToast: "Adicionado em {0}",
    openViewer: "Abrir visualizador",
    generationDetails: "Detalhes da geração",
    toggleDetails: "Alternar detalhes (I)",
    copy: "Copiar",
    copied: "Copiado",
    promptApplied: "Prompt aplicado",
    noJobMetadata: "Nenhum histórico de geração encontrado para este arquivo.",
    embeddedMetaBadge: "Metadados do arquivo",
    inputsUsed: "Entradas utilizadas",
    jobOutputs: "Saídas deste job",
    openInHistory: "Abrir no histórico",
    removeFromHistory: "Remover do histórico",
    removeFromHistoryConfirm: "Remover este registro de job do histórico? O arquivo de mídia no disco será mantido.",
    promptLabel: "Prompt",
    expandedPromptLabel: "Prompt expandido",
    fileSizeLabel: "Tamanho do arquivo",
    createdAtLabel: "Criado em",
    galleryModeLabel: "Galeria de saídas",
    galleryModeContinuous: "Lista contínua",
    galleryModePaged: "Paginada",
    galleryPageSize: "Itens por página",
    loadMore: "Carregar mais ({0} restantes)",
    loadingMore: "Carregando…",
    pageOf: "Página {0} / {1}",
    prevPage: "Ant.",
    nextPage: "Próx.",
    repeatCountTitle: "Número de repetições (1–500)",
    batchLabel: "Lote",
    batchStopRemaining: "Parar pendentes",
    batchStopRemainingTitle: "Impedir o envio das execuções restantes (jobs em andamento continuarão salvo cancelamento individual)",
    batchSettingsLabel: "Execução em lote",
    batchConcurrencyLabel: "Máx. de jobs simultâneos",
    batchConfirmLabel: "Confirmar lote a partir de",
    batchConfirmHint: "0 = nunca perguntar",
    batchConfirmPrompt: "Enfileirar {0} execuções de \"{1}\"? (As execuções pendentes podem ser interrompidas a qualquer momento.)",

    runpodServerless: "RunPod (Serverless / Pod)",
    apiKey: "Chave de API",
    apiKeySet: "(definida — vazio = manter)",
    getApiKey: "Obter sua chave de API →",
    endpointId: "Endpoint ID ou URL do Pod",
    detect: "Detectar da conta",
    detecting: "Detectando…",
    noEndpoints: "Nenhum endpoint encontrado nesta conta",
    pickEndpoint: "— escolha um endpoint —",
    switchEndpoint: "Trocar endpoint RunPod",
    refreshEndpoints: "Atualizar",
    openRunpodSettings: "Configurações RunPod",
    endpointNotInList: "Endpoint atual não encontrado na lista ativa",
    endpointNotSet: "não definido",
    chatLlm: "Chat (LLM)",
    service: "Serviço",
    openaiCompat: "Endpoint compatível com OpenAI",
    selectModel: "— selecione um modelo —",
    customModel: "Personalizado (digitar manualmente)",
    saveKeyHint: "Salve a chave de API abaixo para listar os modelos.",
    runpodKeyHint: "Usa a chave de API do RunPod acima — a cobrança é por token na sua conta RunPod.",
    s3Section: "Armazenamento de saídas (S3)",
    s3ModeLabel: "Modo de offload S3",
    s3ModeAuto: "Auto (Volume anexado ao endpoint)",
    s3ModeRunpodVolume: "Volume S3 dedicado no RunPod",
    s3ModeCloudflareR2: "Cloudflare R2 / S3 personalizado",
    s3ModeOff: "Desativado",
    s3EndpointUrl: "URL do endpoint",
    s3BucketName: "Nome do bucket",
    s3Region: "Região",
    s3CleanupAfterDownload: "Excluir arquivo remoto após download",
    s3TestConnection: "Testar conexão S3",
    s3Testing: "Testando…",
    s3TestOk: "Conexão S3 OK",
    s3DedicatedVolumePick: "Selecionar volume RunPod com S3…",
    s3RefreshVolumes: "Atualizar",
    s3NoS3Volumes: "Nenhum volume RunPod com S3 encontrado",
    s3OffHint: "Saídas Serverless >10 MB exigem S3 (Pods não exigem).",
    s3Hint: "Necessário para baixar vídeos grandes — eles são enviados ao network volume do endpoint. Crie as credenciais no console do RunPod.",
    s3AccessId: "S3 Access ID",
    s3AccessSecret: "S3 Access Secret",
    s3Volume: "ID do Network Volume",
    s3Datacenter: "Datacenter",
    s3Detect: "Detectar do endpoint",
    s3Detecting: "Detectando…",
    s3AutoFilled: "Preenchido automaticamente de {0}",
    s3NoVolume: "Nenhum network volume anexado a este endpoint",
    s3EndpointNotFound: "Endpoint não encontrado nesta conta RunPod",
    save: "Salvar",
    saving: "Salvando…",
    close: "Fechar",
    settingsGroupLocal: "IVIai Studio (Local)",
    settingsGroupRemote: "Remoto e Integrações",
    settingsTabLocal: "Visual e Interface",
    settingsTabStorage: "Armazenamento e Dados",
    settingsTabRunpod: "RunPod e S3",
    settingsTabComfyCloud: "Comfy Cloud",
    comfyCloudTitle: "Comfy Cloud (cloud.comfy.org)",
    comfyCloudBaseUrl: "URL base",
    comfyCloudBaseUrlHint: "Padrão: https://cloud.comfy.org (ou URL de um Comfy API Deployment).",
    comfyCloudSendPartnerKey: "Enviar chave para Partner Nodes (api_key_comfy_org)",
    comfyCloudSendPartnerKeyHint: "Necessário para Partner Nodes pagos (Gemini, OpenAI, Seedream, etc.) em cloud.comfy.org. Consome créditos da sua conta Comfy.org.",
    comfyCloudCustomHostKeyWarning: "Aviso: a URL configurada não é https://cloud.comfy.org. Sua chave de API será enviada em extra_data para este host customizado.",
    studioPartnerKeyLabel: "Chave Partner Nodes (api_key_comfy_org)",
    studioPartnerKeyInherit: "Herdar de Settings",
    studioPartnerKeyEnabled: "Sempre enviar",
    studioPartnerKeyDisabled: "Nunca enviar",
    comfyCloudRemoteCleanup: "Limpeza de mídia remota após download",
    comfyCloudRemoteCleanupHint: "Exclui automaticamente os assets remotos no Comfy Cloud após o download local.",
    remoteCleanupOff: "Desativado (manter mídia remota)",
    remoteCleanupOutputs: "Excluir apenas saídas remotas",
    remoteCleanupAll: "Excluir saídas remotas e entradas enviadas",
    studioRemoteCleanupLabel: "Limpeza de mídia remota",
    studioRemoteCleanupInherit: "Herdar de Settings",
    studioRemoteCleanupHint: "Exclui os assets remotos no Comfy.org somente após o download local bem-sucedido.",
    comfyCloudTestConn: "Testar conexão",
    comfyCloudTesting: "Testando…",
    comfyCloudConnected: "Conectado",
    comfyCloudGetKey: "Gerenciar chaves API do Comfy Cloud",
    settingsTabLlm: "Assistente de Prompt (LLM)",
    settingsUnsavedChanges: "Alterações remotas/backend não salvas",
    settingsLocalAutoSaved: "Preferências locais são aplicadas automaticamente",
    settingsStatusConfigured: "Configurado",
    settingsStatusKeyMissing: "Chave de API necessária",
    batchConfirmSection: "Confirmação de segurança de lote",
    appUpdatesSection: "Aplicativo",
    runpodConcurrencySection: "Concorrência de jobs e workers RunPod",
    runpodHealthReady: "Pronto",
    runpodHealthInit: "Cold start",
    runpodHealthThrottled: "Limitado",
    runpodHealthOffline: "Offline",
    runpodHealthOnline: "Online",
    runpodPodStart: "Iniciar",
    runpodPodStop: "Parar",
    runpodPodRestart: "Reiniciar",
    runpodPodAutoStop: "Auto-stop",
    runpodPodClearAutoStop: "Remover",
    runpodOpenComfyUi: "ComfyUI",
    runpodPodStoppedHint: "Inicie o Pod antes de selecioná-lo.",
    runpodWorkersMinLabel: "Workers mín",
    runpodWorkersMaxLabel: "Workers máx",
    runpodIdleTimeoutLabel: "Idle timeout (s)",
    runpodExecTimeoutLabel: "Timeout exec. (s)",
    runpodScalerTypeLabel: "Tipo de scaler",
    runpodScalerValueLabel: "Valor do scaler",
    runpodApplyConfig: "Aplicar config",
    runpodApplyingConfig: "Aplicando...",
    runpodApplyConfigDone: "Configuração Serverless atualizada.",
    runpodPurgeQueue: "Limpar fila",
    runpodPurgeQueueConfirm: "Limpar {0} job(s) na fila?",
    runpodPurgeQueueDone: "{0} job(s) removidos da fila.",
    runpodPresetEconomy: "Econômico",
    runpodPresetInteractive: "Sessão Interativa",
    runpodPresetBatch: "Batch Turbo",
    runpodPodControlTitle: "Controle do Pod",
    livePreviewTitle: "Live Preview",
    livePreviewDownload: "Baixar preliminar",
    livePreviewAbort: "Abortar geração",
    livePreviewEmpty: "Aguardando primeiro frame...",
    modeRunpod: "RunPod Control Center",
    runpodCenterCompute: "Pod/Serverless",
    runpodCenterLogs: "Logs",
    runpodCenterVolumes: "Armazenamento",
    runpodFreeVram: "Limpar VRAM",
    runpodTerminatePod: "Terminar",
    livePreviewToggleLabel: "Live Preview",
    livePreviewComfyCloudHint: "Live Preview — No Comfy.org, depende dos quadros ou saídas intermediárias da API remota (sem vídeo passo-passo)",
    livePreviewStudioTitle: "Live Preview",
    livePreviewStudioMode: "Modo",
    livePreviewStudioSampler: "Sampler alvo",
    livePreviewStudioTaehv: "Modelo TAEH",
    livePreviewStudioDefaultOn: "Ativo por padrão",
    stageQueued: "Fila",
    stageMedia: "Mídia",
    stageExecuting: "Execução",
    stageDownload: "Download",
    runpodNewCompute: "+ Novo Pod / Serverless",
    runpodModalCreatePod: "Criar RunPod Pod",
    runpodModalCreateServerless: "Criar Endpoint Serverless",
    runpodModalCreatePopulate: "Popular Storage (Pod CPU auto-terminável)",
    runpodPresetPodGpu: "Pod GPU",
    runpodPresetPodCpu: "Pod CPU Manut.",
    runpodPresetPopulate: "Popular Storage",
    runpodPresetServerless: "Serverless Prod",
    runpodPresetsLabel: "Presets:",
    runpodNameLabel: "Nome",
    runpodDockerImageLabel: "Imagem Docker (Docker Hub)",
    runpodDockerCustomToggle: "Customizada",
    runpodDockerListToggle: "Usar lista Docker Hub",
    runpodDockerLoading: "Carregando tags...",
    runpodVolumeSection: "Network Volume (Storage)",
    runpodNewVolumeBtn: "Novo Volume",
    runpodNoVolumeOption: "Sem Network Volume (efêmero)",
    runpodVolumeNamePlaceholder: "Nome do volume",
    runpodVolumeMinGbError: "O tamanho mínimo de um volume RunPod é 10 GB.",
    runpodDatacenterLabel: "Data Center",
    runpodDatacenterGpuAvail: "Disponibilidade de GPUs em {0}",
    runpodDatacenterCpuAvail: "Disponibilidade de CPUs em {0}",
    runpodNoCpuTag: "Sem CPU",
    runpodDcNoCpuWarning: "Não há instâncias de CPU disponíveis no momento em {0}. A carga inicial de modelos precisará usar um Pod GPU de fallback (auto-terminável ao concluir).",
    runpodDcNoCpuCheapestGpu: "GPU mais barata disponível: {0} (${1}/h · ~${2} / ~{3} min)",
    runpodPopulateGpuFallbackWarn: "Sem CPU disponível em {0} — usando GPU de fallback (${1}/h · ~${2} / ~{3} min). O auto-término está ativado para evitar custos ociosos.",
    runpodPopulateGpuCostWarn: "Modo GPU selecionado (${0}/h · ~${1} / ~{2} min). CPU é mais barata quando disponível; mantenha o auto-término ativado.",
    runpodPopulateNoGpuAvail: "Nenhuma GPU disponível neste datacenter para popular o volume.",
    runpodFinBalanceLabel: "Saldo",
    runpodFinBurnLabel: "Custo atual",
    runpodFinRunwayLabel: "Término est.",
    runpodFinRunwayWarn: "Saldo baixo: termina em {0}",
    runpodFinRunwayCrit: "Saldo crítico: termina em {0}",
    runpodFinStorageOnly: "só storage: {0}",
    runpodFinTopUpBtn: "Recarregar",
    runpodFinDaysShort: "d",
    runpodFinOverYear: "> 1 ano",
    runpodServerlessVolumeRequired: "Endpoints Serverless exigem um Network Volume ou Global Volume pré-populado para evitar o download de modelos a cada inicialização.",
    runpodCreateVolumeNowBtn: "Criar Volume agora",
    runpodEphemeralBadge: "Efêmero",
    runpodEphemeralPodWarn: "Pod efêmero: os modelos (~{0} GB) serão baixados no 1º boot usando esta GPU (~{1} min · ~${2}) com VOLUME_READ_ONLY=false e apagados ao terminar o Pod.",
    runpodEphemeralProfileRequired: "Selecione ao menos um perfil em MODEL_PROFILES para um Pod efêmero.",
    runpodPodAddModelsBtn: "Modelos",
    runpodPodDownloadModelsBtn: "Baixar no Pod",
    podPreparingBanner: "O Pod selecionado ainda está em preparação ({0}) — a submissão de workflows fica indisponível até concluir.",
    podUnavailableTooltip: "Pod indisponível: aguardando conclusão do boot / carga de modelos",
    openRunpodControlCenterBtn: "Abrir Control Center",
    settingsNavRunpodControl: "RunPod Control Center",
    noRunpodEndpointBanner: "No RunPod Pod or Serverless endpoint configured — create or select one in RunPod Control Center to submit workflows.",
    noRunpodEndpointTooltip: "Configure or select a RunPod Pod/Serverless endpoint to execute workflows",
    podOfflineBanner: "The selected Pod is offline or terminated — select or create another Pod/Serverless in RunPod Control Center.",
    podFailedBanner: "ComfyUI failed to start on the selected Pod — check Logs or restart the Pod in RunPod Control Center.",
    runpodHighPerfBadge: "Alta velocidade",
    runpodVolumeEstMonthly: "~${0}/mês (${1}/GB)",
    runpodVolumeTypeRegional: "Network Volume (Regional)",
    runpodVolumeTypeGlobal: "Global Volume",
    runpodGlobalVolumesTitle: "Volumes Globais",
    runpodGlobalVolumeHint: "Acessível entre regiões, escala automaticamente sem limite fixo de GB.",
    runpodGlobalVolumeNamePlaceholder: "Nome do volume global",
    runpodGlobalVolumeEmpty: "Nenhum volume global encontrado.",
    runpodVolumeExtendBtn: "Estender / Renomear",
    runpodVolumeRenameBtn: "Renomear",
    runpodVolumeDeleteBtn: "Excluir",
    runpodVolumeInUseBadge: "Em uso ({0})",
    runpodVolumeExtendIrreversible: "Aviso: o tamanho só pode aumentar e não poderá ser reduzido depois.",
    runpodVolumeExtendPrompt: "O novo tamanho deve ser >= {0} GB e <= 4096 GB.",
    runpodVolumeDeleteConfirm: "Digite \"{0}\" para excluir permanentemente este volume e todos os seus dados:",
    runpodVolumeInUseWarning: "Este volume está vinculado a: {0}. Desvincule ou termine antes.",
    runpodVolumeSaveBtn: "Salvar",
    runpodDeleteServerlessConfirm: "Digite \"{0}\" para excluir permanentemente este endpoint Serverless:",
    runpodHardwareLabel: "Hardware",
    runpodAvailInRegion: "Disponibilidade em {0}",
    runpodAvailGlobal: "Disponibilidade global",
    runpodLoadingHardware: "Consultando disponibilidade...",
    runpodUnavailable: "Indisponível",
    runpodOutOfCapacity: "Sem capacidade",
    runpodGenLatest: "Última geração",
    runpodGenPrevious: "Geração anterior",
    runpodGenAll: "Todas",
    runpodWorkerPriority: "Prioridade do worker",
    runpodPriorityAvailability: "Disponibilidade",
    runpodPriorityLeastVram: "Menor VRAM",
    runpodPriorityMostVram: "Maior VRAM",
    runpodPriorityLowestCost: "Menor custo",
    runpodReadOnlyLabel: "VOLUME_READ_ONLY=true (recomendado para GPU; desmarque para manutenção)",
    runpodAutoPopulateLabel: "Baixar modelos selecionados ao iniciar (VOLUME_AUTOPOPULATE=true)",
    runpodAutoTerminateLabel: "Terminar automaticamente o Pod CPU ao concluir o download",
    runpodShowPorts: "Portas",
    runpodHidePorts: "Ocultar portas",
    runpodExposedPorts: "Portas expostas",
    runpodEnableFlashboot: "Ativar FlashBoot",
    runpodProfilesSection: "MODEL_PROFILES",
    runpodProfilesServerlessHint: "Perfis esperados no volume (Serverless não faz download automático em cold start).",
    runpodProfilesPodHint: "Para popular um volume vazio pagando menos (~$0.06/h), use o preset Popular Storage.",
    runpodProfilesPopulateHint: "Inicia um Pod CPU barato, baixa os modelos faltantes e termina automaticamente ao concluir.",
    runpodEstimatedLabel: "Estimado:",
    runpodExceedsVolume: "(excede o volume!)",
    runpodCreateAction: "Criar",
    runpodCreatingAction: "Criando...",
    runpodStartPopulateAction: "Iniciar e Monitorar",
    runpodPopulateVolumeBtn: "Popular (CPU)",
    runpodPopulateMonitorTitle: "Monitor de Carga do Storage",
    runpodPopulateCancelBtn: "Cancelar e Terminar",
    runpodImageRequiredError: "Selecione ou informe uma imagem Docker.",
    runpodVolumeRequiredPopulateError: "Selecione um Network Volume para popular.",
    runpodMaintOptionsTitle: "Opções de manutenção (update-models.sh)",
    runpodLogsTargetLabel: "Alvo",
    runpodLogsWorkerLabel: "Worker",
    runpodLogsNoWorkers: "Nenhum worker ativo no momento — os logs aparecem enquanto um worker estiver em execução.",
    runpodLogsNoTarget: "Selecione um Pod ou endpoint Serverless para inspecionar logs.",
    runpodLogsFilterPlaceholder: "Filtrar logs...",
    runpodLogsAutoScroll: "Auto-scroll",
    runpodLogsRefresh: "Atualizar",
    runpodLogsClear: "Limpar",
    runpodLogsCopy: "Copiar",
    runpodLogsDownload: "Baixar",
    runpodLogsStopStream: "Parar stream",
    runpodLogsEmpty: "Nenhum log carregado.",
    runpodLogsOpenBtn: "Logs",
    runpodNewPod: "+ Novo Pod",
    runpodNewServerless: "+ Novo Serverless",
    runpodCpuMaintPod: "Criar CPU Maintenance Pod",
    runpodLiveStream: "Stream ao vivo",
    runpodUpdateModels: "Atualizar modelos",
    runpodModeServerless: "Serverless",
    runpodModePod: "Pod (fila sequencial)",
    runpodRemoteWorkersLabel: "Máx. de workers remotos",
    runpodRemoteWorkersBadge: "Máx. {0} worker(s)",
    runpodCheckEndpoint: "Atualizar do RunPod",
    runpodMatchRemote: "Igualar ao RunPod ({0})",
    runpodSetToOne: "Definir como 1",
    runpodPodConcurrencyHint: "Pods executam o ComfyUI sequencialmente (1 job por vez). Manter a concorrência local em 1 evita longas filas remotas.",
    runpodAboveRemoteHint: "A concorrência local ({0}) excede o máximo atual de workers do endpoint ({1}). Jobs extras aguardarão na fila do RunPod salvo se aumentar o limite abaixo.",
    runpodHighConcurrencyHint: "Alta concorrência pode iniciar vários workers de GPU simultaneamente e multiplicar custos de uso/cold-start.",
    runpodRemoteScaleTitle: "Atualizar máx. de workers Serverless no RunPod",
    runpodRemoteScaleHint: "Atualiza diretamente workers.max no endpoint Serverless do RunPod (1–50). Afeta todos os clientes que usam este endpoint.",
    runpodSyncLocalCheckbox: "Também definir o máximo local de jobs simultâneos do IVIai Studio para este valor",
    runpodApplyRemoteWorkers: "Aplicar ao RunPod",
    runpodApplyingRemoteWorkers: "Atualizando…",
    runpodApplyRemoteConfirm: "Atualizar o endpoint Serverless '{0}' do RunPod para permitir até {1} worker(s) simultâneo(s)? Isso altera sua configuração remota no RunPod e pode aumentar os custos de GPU em lotes.",
    runpodApplyRemoteDone: "Endpoint Serverless do RunPod atualizado para no máximo {0} worker(s).",
    dataDirSection: "Pasta de armazenamento de dados",
    dataDirActive: "Pasta ativa",
    dataDirInputLabel: "Caminho da pasta",
    dataDirPlaceholder: "Deixe vazio ou clique em Procurar para escolher uma pasta",
    dataDirBrowse: "Procurar…",
    dataDirApply: "Aplicar",
    dataDirApplying: "Aplicando…",
    dataDirResetDefault: "Restaurar padrão",
    dataDirCopySettings: "Copiar configurações atuais se a pasta de destino não tiver",
    dataDirCopySettingsHint: "Um settings.json existente na pasta de destino nunca é sobrescrito.",
    dataDirChangedNotice: "Pasta de dados atualizada imediatamente.",
    dataDirSourceDefault: "Padrão",
    dataDirSourceCustom: "Personalizada",
    dataDirSourceCli: "CLI --data-dir",
    dataDirSourceEnv: "Ambiente",
    dataDirSourceFallback: "Fallback",
    dataDirCliHint: "Esta sessão iniciou com --data-dir. Aplicar uma nova pasta aqui atualiza a sessão ativa imediatamente e a salva como padrão.",
    dataDirFallbackBanner: "A pasta configurada '{0}' está indisponível — usando fallback '{1}'.",
    dataDirFallbackReason: "Motivo: {0}",
    dataDirOpenSettings: "Abrir configurações",
    storageCleanupButton: "Limpar dados gerados…",
    storageCleanupTitle: "Limpar dados gerados e redefinir histórico",
    storageCleanupWarning: "Ação irreversível: mídias geradas, entradas enviadas, miniaturas, histórico de prompts/jobs e rascunhos salvos nesta pasta serão excluídos permanentemente sem possibilidade de recuperação.",
    storageCleanupBaseDir: "Pasta base a ser limpa",
    storageCleanupLoading: "Calculando arquivos e espaço…",
    storageCleanupOutputs: "Saídas (imagens, vídeos, áudio)",
    storageCleanupUploads: "Mídias de entrada enviadas",
    storageCleanupThumbs: "Cache de miniaturas",
    storageCleanupDatabase: "Banco de gerações e prompts (jobs.db)",
    storageCleanupDatabaseDetail: "{0} jobs, {1} lotes",
    storageCleanupSettings: "Configurações salvas (settings.json — tokens de API, S3, LLM)",
    storageCleanupTotal: "Total a excluir permanentemente",
    storageCleanupPreservedHint: "Workflows sincronizados e wildcards são preservados. Rascunhos do navegador (localStorage) também serão limpos.",
    storageCleanupKeepSettings: "Manter Token da API, S3, LLM e outras configurações",
    storageCleanupKeepSettingsHint: "Desmarque para limpar também credenciais e configurações em settings.json.",
    storageCleanupActiveBlocked: "Não é possível limpar enquanto houver jobs ou lotes ativos. Aguarde a conclusão ou cancele-os primeiro.",
    storageCleanupConfirmLabel: "Digite YES (em maiúsculas) para confirmar a exclusão permanente:",
    storageCleanupConfirmPlaceholder: "YES",
    storageCleanupConfirmButton: "Excluir permanentemente",
    storageCleanupRunning: "Excluindo…",
    storageCleanupDone: "{0} arquivo(s) limpo(s) ({1}) e banco de gerações redefinido.",
    storageCleanupSkipped: "{0} arquivo(s) não puderam ser removidos (possivelmente em uso).",
    storageCleanupFilesCount: "{0} arquivos",
    updateAvailable: "IVIai Studio v{0} disponível",
    updateIgnoreVersion: "Ignorar esta versão",
    updateIgnoredNotice: "Versão v{0} ignorada. Você pode retomar a atualização a qualquer momento em Configurações → Aplicativo.",
    updateDismissedNotice: "Aviso dispensado nesta sessão. Você também pode atualizar a qualquer momento em Configurações → Aplicativo.",
    updateWhatsNew: "Novidades",
    updateInstallNow: "Atualizar agora",
    updateManualDownload: "Download manual",
    updateDownloading: "Baixando atualização...",
    updateVerifying: "Verificando SHA-256...",
    updateRestarting: "Reiniciando o IVIai Studio...",
    updateActiveJobsWarning: "Há jobs ou renderizações em andamento. Atualizar agora interromperá os processos locais e reiniciará o app.",
    updateAutoCheckLabel: "Verificar atualizações automaticamente ao iniciar",
    updateAutoCheckDesc: "Verifica uma vez ao abrir o IVIai Studio e exibe um banner discreto se houver uma nova versão disponível.",
    updateLater: "Depois",
    updateNoNotes: "Nenhuma nota de lançamento disponível para esta versão.",
    updateDownload: "Baixar",
    updateDetails: "Novidades",
    updateCheck: "Verificar atualizações",
    updateUpToDate: "v{0} — atualizado",
    updateNoReleases: "v{0} — sem versões publicadas",
    updateFailed: "Falha ao verificar atualizações",

    promptPlaceholder: "Prompt — digite __ para wildcards (ex.: __pmp/act*__)",
    browseOptions: "Explorar opções",
    typePlaceholder: "Digite…",
    send: "Enviar",

    backendUrl: "URL do Backend",
    backendUrlHint: "Deixe vazio = mesma origem (GUI servida pelo backend)",
    chatModel: "Modelo de chat",
    backendGguf: "GGUF (local)",
    backendHf: "HF Transformers",
    model: "Modelo",
    maxTokens: "Máx. de tokens",
    temperature: "Temperatura",
    enableThinking: "Habilitar raciocínio",
    noWorkflowSelected: "Nenhum workflow selecionado",
    welcomeTitle: "Olá, eu sou o IVIai Studio",
    welcomeBody: "Selecione um workflow e me diga o que fazer. Posso ajustar parâmetros e executá-lo no ComfyUI.",
    userInitial: "U",
    assistantInitial: "Q",
    thinking: "Pensando",
    placeholder: "ex.: defina steps como 25 e execute o workflow...",
    addImage: "Adicionar imagem",
    output: "Saída",
    thinkingStatus: "Qwen está pensando…",
    errorPrefix: "Erro: {0}",

    modeWorkflows: "Workflows",
    modeOutputs: "Saídas",
    expandToLibrary: "Expandir para Biblioteca",
    collapseToCompact: "Modo reduzido",
    chatEmptyHint: "Peça ajuda para escrever seu prompt — a resposta pode ser inserida no campo Prompt do formulário.",
    chatUseAsPrompt: "Usar como prompt",
    expandHistory: "Expandir Histórico",
    selectJobHint: "Selecione um job na lista para visualizar o preview e os parâmetros de geração.",
    copyPrompt: "Copiar prompt",
    copyError: "Copiar erro",
    librarySearchPlaceholder: "Buscar prompts, metadados, parâmetros, workflows… (/)",
    libraryFavorites: "Favoritos",
    libraryAllMedia: "Todas as Mídias",
    libraryWorkflowsFilter: "Workflows",
    libraryUnlinkedOutputs: "Externos / Outros",
    librarySubfoldersFilter: "Pastas",
    libraryRootFolder: "Raiz",
    libraryDateFilter: "Período",
    libraryDateAll: "Tudo",
    libraryDateToday: "Hoje",
    libraryDate7d: "7d",
    libraryDate30d: "30d",
    librarySortNewest: "Mais recentes",
    librarySortOldest: "Mais antigos",
    librarySortLargest: "Maior tamanho",
    librarySortName: "Nome A–Z",
    librarySortFavorites: "Favoritos primeiro",
    libraryReindex: "Sincronizar pasta",
    libraryReindexing: "Sincronizando…",
    libraryReindexDone: "Sincronizado ({0} arquivos, +{1} novos)",
    libraryClearFilters: "Limpar filtros",
    libraryNoResults: "Nenhuma saída corresponde à busca ou aos filtros atuais.",
    libraryStorageUsage: "{0} arquivos · {1}",
    librarySelectHint: "Selecione uma imagem, vídeo ou áudio para inspecionar seu prompt e metadados de geração.",
    libraryInspectorToggle: "Alternar inspetor",
    libraryFavoriteAdd: "Adicionar aos favoritos (F)",
    libraryFavoriteRemove: "Remover dos favoritos (F)",
    libraryBatchFavorite: "Favoritar",
    libraryBatchUnfavorite: "Desfavoritar",
    libraryDeleteFavoritesConfirm: "Atenção: {0} item(ns) selecionado(s) está(ão) marcado(s) como Favoritos. Excluir permanentemente?",
    libraryOpenFullscreen: "Abrir em tela cheia",

    libraryCollections: "Coleções",
    libraryNewCollection: "Nova coleção",
    libraryCollectionNamePlaceholder: "Nome da coleção…",
    libraryRenameCollection: "Renomear coleção",
    libraryDeleteCollectionConfirm: "Excluir a coleção '{0}'? Os arquivos de mídia no disco não serão excluídos.",
    libraryNoCollections: "Nenhuma coleção ainda",
    libraryAddToCollection: "Adicionar à coleção",
    libraryRemoveFromCollection: "Remover da coleção",
    libraryTags: "Tags",
    libraryAddTag: "Adicionar tag",
    libraryAddTagPlaceholder: "+ Adicionar tag…",
    libraryBatchAddTag: "Tag",
    libraryNotes: "Notas",
    libraryNotesPlaceholder: "Adicionar notas pessoais (pesquisáveis)…",
    libraryNotesSaved: "Salvo",
    libraryLayoutGrid: "Grade uniforme",
    libraryLayoutMasonry: "Layout Masonry",
    libraryDensitySmall: "Compacto",
    libraryDensityMedium: "Médio",
    libraryDensityLarge: "Grande",
    libraryGroupByDate: "Agrupar por data",
    libraryHoverPreview: "Prévia de vídeo ao passar o mouse",
    libraryDateGroupToday: "Hoje",
    libraryDateGroupYesterday: "Ontem",
    libraryDateGroupThisWeek: "Esta semana",
    libraryDateGroupThisMonth: "Este mês",
    lightboxZoomIn: "Mais zoom (+)",
    lightboxZoomOut: "Menos zoom (-)",
    lightboxZoomReset: "Redefinir zoom (0)",
    lightboxPrevFrame: "Quadro anterior (,)",
    lightboxNextFrame: "Próximo quadro (.)",
    lightboxLoop: "Repetir (L)",
    lightboxSpeed: "Velocidade de reprodução",

    libraryBatchEdit: "Edição em lote",
    libraryBatchTitle: "Edição em lote ({0})",
    libraryBatchSummary: "{0} selecionados · {1} · {2} fav.",
    libraryBatchTagsApplyAll: "Aplicar a todos",
    libraryBatchTagsRemoveAll: "Remover de todos",
    libraryBatchNotesCount: "{0}/{1} já possuem notas",
    libraryBatchNotesAppend: "Anexar",
    libraryBatchNotesReplace: "Substituir",
    libraryBatchNotesClear: "Limpar notas",
    libraryBatchNotesClearConfirm: "Limpar notas pessoais de todos os {0} item(ns) selecionado(s)?",
    libraryBatchNotesReplaceWarn: "O modo Substituir sobrescreverá as notas existentes em {0} item(ns).",
    libraryBatchApplyNotes: "Aplicar notas",
    libraryBatchCreateAndAdd: "Nova coleção e adicionar…",
    libraryBatchApplied: "Aplicado",

    libraryDateCustom: "Personalizado",
    libraryDateFrom: "De",
    libraryDateTo: "Até",
    libraryTimelineCalendar: "Calendário",
    libraryTimelineAllDates: "Todas as datas",
    libraryTimelineNoDates: "Nenhum item com data",
    libraryTimelineFilterMonth: "Filtrar mês inteiro",
    libraryTimelineModeDay: "Dia",
    libraryTimelineModeRange: "Intervalo",
    libraryTimelineRangeHint: "Clique no dia inicial e depois no dia final",
    libraryTimelinePrevMonth: "Mês ativo anterior",
    libraryTimelineNextMonth: "Próximo mês ativo",
    libraryGroupIsolate: "Filtrar este período",
    libraryGroupSelect: "Selecionar grupo",
    libraryGroupDeselect: "Desmarcar grupo",
    librarySearchDateHint: "Suporta date:AAAA-MM, date:AAAA-MM-DD, after:, before:",

    libraryCompare: "Comparar (A/B)",
    compareTitle: "Comparar A / B",
    compareSideBySide: "Lado a lado",
    compareSplitSlider: "Cortina deslizante",
    compareSwap: "Inverter A ↔ B (S)",
    compareOnlyDiffs: "Mostrar apenas diferenças",
    compareMetadataDiff: "Diff de metadados e parâmetros",
    compareNoDiffs: "Nenhuma diferença de metadados encontrada entre A e B.",
    compareField: "Campo",
    comparePlaySync: "Reproduzir em sincronia (Espaço)",
    comparePauseSync: "Pausar (Espaço)",
    compareRestartSync: "Reiniciar ambos",
    compareFileSize: "Tamanho",
    compareCreated: "Criado em",
    compareWorkflow: "Workflow",
    compareElapsed: "Tempo de execução",
    compareCost: "Custo",
    comparePrompt: "Prompt",
    compareExpandedPrompt: "Prompt expandido",
    libraryShowInFolder: "Mostrar na pasta",
    libraryOpenOutputsFolder: "Abrir pasta de saídas",
    libraryRename: "Renomear arquivo",
    libraryRenamePlaceholder: "Novo nome do arquivo…",
    libraryRenameError: "Não foi possível renomear o arquivo.",
    libraryExport: "Exportar…",
    exportTitle: "Exportar mídias para pasta",
    exportScope: "Itens para exportar",
    exportScopeSelected: "Selecionados ({0})",
    exportScopeFavorites: "Todos os Favoritos ({0})",
    exportScopeCollection: "Coleção",
    exportDestLabel: "Pasta de destino",
    exportDestPlaceholder: "Escolha ou digite o caminho da pasta de destino…",
    exportBrowse: "Procurar…",
    exportIncludeMeta: "Copiar também arquivos .meta.json",
    exportConflictLabel: "Se o arquivo já existir",
    exportConflictSkip: "Pular existentes",
    exportConflictRename: "Renomear (_1, _2)",
    exportStart: "Exportar arquivos",
    exportRunning: "Exportando…",
    exportDone: "{0} arquivo(s) exportado(s) ({1}){2}.",
    exportOpenDest: "Abrir pasta",
    storageCleanupPreserveFavorites: "Preservar Favoritos ({0} itens · {1})",
    storageCleanupPreserveFavoritesHint: "Mantém os arquivos favoritados, suas tags/notas/coleções e o histórico de jobs vinculado, excluindo todo o restante.",
    storageCleanupFavoritesBadge: "{0} favorito(s) protegido(s) ({1})",
    storageCleanupPreservedDone: " {0} favorito(s) preservado(s).",
    libraryCleanupPreset: "Limpeza: não fav. +30d",
    libraryExcludeFavoritesChip: "Somente não favoritos",

    modeEditor: "Editor de vídeo",
    modeStudio: "Workflow Studio",
    studioEditMeta: "Editar no Studio (.meta)",
    studioCloneToCustom: "Clonar para Custom",
    studioTabCustom: "Custom",
    studioTabClone: "Clonar RunPod",
    studioTabComfy: "Comfy.org",
    studioTabImport: "Importar JSON",
    studioSave: "Salvar",
    studioSaveAndRun: "Salvar e Abrir",
    studioSync: "Atualizar do Comfy.org",
    studioDelete: "Excluir",
    studioDeleteRemoteConfirm: "Excluir também o workflow remoto no Comfy.org",
    studioNodesTitle: "Nós do Grafo",
    studioParamsTitle: "Formulário e Parâmetros (.meta)",
    studioPreviewTitle: "Preview ao Vivo",
    studioJsonMode: "JSON",
    studioVisualMode: "Visual",
    studioNoSelection: "Selecione um workflow customizado, clone um oficial do RunPod, baixe do Comfy.org ou importe um JSON API.",
    studioDownloadAndEdit: "Baixar e Editar",
    studioImportedBadge: "Importado",
    studioDropJsonHint: "Arraste um arquivo JSON API do ComfyUI aqui ou clique para selecionar",
    studioWidgetLabel: "Controle Visual",
    studioRoleLabel: "Papel",
    studioRoleNone: "Nenhum (campo simples)",
    studioRolePrimaryPrompt: "Prompt principal",
    studioRolePromptModifier: "Modificador de prompt",
    studioRoleRandomSeed: "Seed aleatória (-1)",
    studioRoleEnhancerToggle: "Alternador do enhancer",
    studioRoleBypassToggle: "Alternador de bypass",
    studioRoleMediaImage: "Entrada de imagem",
    studioRoleMediaVideo: "Entrada de vídeo",
    studioRoleMediaAudio: "Entrada de áudio",
    studioRoleResolutionSplit: "Divisão de resolução",
    studioTargetReadonly: "Target (somente leitura)",
    studioChangeBinding: "Alterar vínculo…",
    studioKeyDuplicate: "Esta chave já é usada por outro campo.",
    studioKeyIdLabel: "Chave (ID único)",
    studioSectionLabel: "Seção",
    studioSetPrimaryPrompt: "Definir como Prompt principal",
    studioPrimaryPromptBadge: "Prompt Principal",
    studioSearchOptionsPlaceholder: "Buscar opções…",
    studioWildcardPrefix: "Prefixo de wildcard",
    studioMaxImages: "Máx. de imagens",
    studioImageTargets: "Slots de imagem destino (ordenados)",
    studioAddImageTarget: "+ Adicionar destino LoadImage…",
    studioAutoBindImages: "Auto-vincular LoadImages conectados",
    studioConsolidateImages: "Consolidar em 1 campo multi-imagem",
    studioUnusedNode: "sem uso",
    studioSlotLabel: "Slot",
    studioUnsavedBadge: "Não salvo",
    studioRevert: "Reverter",
    studioRevertTitle: "Reverter alterações não salvas?",
    studioRevertDesc: "Todas as edições não salvas neste workflow serão descartadas e restauradas para o último estado salvo.",
    studioRevertConfirm: "Reverter alterações",
    studioUnsavedLeaveTitle: "Alterações não salvas",
    studioUnsavedLeaveDesc: "Você possui alterações não salvas neste workflow. O que deseja fazer?",
    studioSaveAndContinue: "Salvar alterações",
    studioDiscardChanges: "Descartar alterações",
    studioKeepEditing: "Continuar editando",
    studioUndo: "Desfazer",
    studioRedo: "Refazer",
    studioRecoveryFound: "Rascunho não salvo encontrado de",
    studioRecoveryRestore: "Recuperar",
    studioRecoveryDismiss: "Descartar",
    studioParentToggle: "Toggle pai (opcional)",
    studioAdvancedParam: "Avançado (key / target / cast / splits)",
    studioPrependPrompt: "Inserir antes do prompt principal",
    studioCastType: "Converter valor",
    studioSplits: "Dividir WxH nos destinos (separados por vírgula)",
    studioAddParam: "+ Adicionar parâmetro",
    studioAddPromptModifier: "Modificador de Prompt (Estilo / Câmera)",
    studioAddResolutionSplit: "Seletor de Resolução (split WxH)",
    studioAddCustomParam: "Parâmetro Personalizado",
    studioBypassGroups: "Grupos de Bypass (toggles opcionais)",
    studioAddBypassGroup: "Adicionar grupo",
    studioCreateBypassToggle: "Criar toggle",
    studioMoreWorkflowMeta: "Mais configurações (tags, ordem, endpoint)",
    studioDragToReorder: "Arraste para reordenar",
    studioStandardKeys: "Chaves padrão",
    studioValidate: "Validar",
    studioValidationPassed: "Workflow válido — nenhum problema encontrado",
    studioValidationErrors: "erros",
    studioValidationWarnings: "avisos",
    studioValidationInfos: "sugestões",
    studioAutoFix: "Corrigir",
    studioAutoFixAll: "Corrigir tudo",
    studioJumpToCard: "Ir para card",
    studioSaveAnyway: "Salvar mesmo assim",
    studioReviewIssues: "Revisar e corrigir",
    studioSaveValidationTitle: "Problemas encontrados antes de salvar",
    studioSeedRandomHint: "Use -1 para gerar um seed aleatório a cada envio",
    editorTitle: "Editor de Vídeo",
    editorSources: "Vídeos Selecionados",
    editorAddFromOutputs: "Adicionar de Saídas",
    editorAddAllFull: "Adicionar todos à sequência",
    editorEmptyTitle: "Nenhum vídeo no editor ainda",
    editorEmptyHint: "Selecione um ou mais vídeos na aba Saídas (seleção múltipla ou inspetor) para cortar e juntar aqui.",
    editorGoToOutputs: "Ir para Saídas",
    editorTrimIn: "Início",
    editorTrimOut: "Fim",
    editorSetIn: "Marcar Início (I)",
    editorSetOut: "Marcar Fim (O)",
    editorResetTrim: "Limpar corte",
    editorPlaySelection: "Loop na seleção",
    editorStepBack: "Voltar 1 frame (←)",
    editorStepForward: "Avançar 1 frame (→)",
    editorSelectedDuration: "Duração do corte",
    editorAddCutToTimeline: "Adicionar corte à sequência",
    editorAddFullToTimeline: "Adicionar inteiro",
    editorUpdateSegment: "Atualizar trecho",
    editorCancelEditSegment: "Cancelar edição",
    editorMuteSegment: "Silenciar áudio",
    editorTimelineTitle: "Sequência para Junção",
    editorTimelineEmpty: "Faça o preview de um vídeo acima, defina Início / Fim (opcional) e adicione à sequência.",
    editorTimelineTotal: "{0} trecho(s) · Total {1}",
    editorClearTimeline: "Limpar sequência",
    editorExportTitle: "Exportar Vídeo",
    editorFilename: "Nome do arquivo",
    editorSaveToOutputs: "Salvar na biblioteca de Saídas",
    editorSubfolder: "Subpasta em Saídas",
    editorDownloadFile: "Baixar pelo app/navegador",
    editorDestinationRequired: "Ative 'Salvar em Saídas' ou 'Baixar' para exportar.",
    editorModeLabel: "Modo de processamento",
    editorModeReencode: "Normalizado (corte exato no frame)",
    editorModeCopy: "Cópia direta rápida (se compatível)",
    editorFormatLabel: "Formato",
    editorQualityLabel: "Qualidade",
    editorQualityHigh: "Alta",
    editorQualityBalanced: "Balanceada",
    editorQualityCompact: "Compacta",
    editorResolutionLabel: "Resolução",
    editorResolutionAuto: "Auto (máxima)",
    editorResolutionFirst: "Igual ao 1º vídeo",
    editorFitLabel: "Ajuste de proporção",
    editorFitContain: "Ajustar (barras pretas)",
    editorFitCover: "Preencher (corte central)",
    editorIncludeAudio: "Incluir trilhas de áudio",
    editorExportBtn: "Renderizar e Exportar",
    editorRendering: "Renderizando…",
    editorRenderDone: "Vídeo renderizado com sucesso!",
    editorRenderCancelled: "Renderização cancelada.",
    editorOpenInOutputs: "Ver em Saídas",
    editorExportToFolder: "Exportar para pasta…",
    editorRevealFile: "Mostrar na pasta",
    editorDuplicateSegment: "Duplicar trecho",
    editorMoveLeft: "Mover para esquerda",
    editorMoveRight: "Mover para direita",
    editorRemoveSource: "Remover da lista",
    editorNoAudioTrack: "Sem áudio",
    libraryEditVideos: "Cortar / Juntar ({0})",
    libraryEditVideo: "Cortar / Editar vídeo",
    libraryEditVideosTooltip: "Abrir vídeos selecionados no Editor de Vídeo",
    editorModeTrimClip: "Recortar Clipe",
    editorModeSequencePreview: "Preview Montado",
    editorPreviewSequenceBtn: "Preview Montado",
    editorSequenceSegmentCounter: "Trecho {0} / {1}",
    editorSequenceLoop: "Loop da sequência",
    editorSequenceRestart: "Reiniciar",
    editorSequencePrev: "Trecho anterior",
    editorSequenceNext: "Próximo trecho",
    editorDragToReorder: "Arraste para reordenar",
    editorEditSegmentCut: "Editar corte",
    editorSaveProject: "Salvar Projeto",
    editorSaveProjectTitle: "Salvar projeto do Editor de Vídeo",
    editorProjectNamePlaceholder: "Nome do projeto…",
    editorProjectSaved: "Projeto salvo",
    editorOpenProject: "Abrir Projeto",
    editorExportProjectFile: "Exportar .iviaiproj.json",
    editorImportProjectFile: "Importar .iviaiproj.json",
    editorAutosaveBanner: "Há uma sessão salva automaticamente ({0} trecho(s) · {1}).",
    editorAutosaveRestored: "Restaurar rascunho automático",
    editorAutosaveSavedAt: "Salvo auto",
    editorProjectsTabDrafts: "Rascunhos Salvos ({0})",
    editorProjectsTabOutputs: "Vídeos Exportados (.iviaiproj.json) ({0})",
    editorProjectsEmptyDrafts: "Nenhum rascunho de projeto salvo ainda.",
    editorProjectsEmptyOutputs: "Nenhum vídeo exportado com arquivo .iviaiproj.json encontrado.",
    editorProjectsAutosaveLabel: "Último Auto-save",
    editorProjectsMissingBadge: "{0} clipe(s) ausente(s)",
    editorProjectsMissingWarning: "Alguns clipes originais deste projeto não estão mais em Saídas e foram ignorados: {0}",
    editorRestoreFromMeta: "Restaurar Projeto no Editor",
    editorDownloadProjectFile: "Baixar .iviaiproj.json",
    editorProjectFileSavedHint: "Arquivo de projeto salvo: {0}",
    editorConfirmRestoreTitle: "Já existe um projeto aberto no Editor",
    editorConfirmRestoreBody: "Deseja carregar '{0}' ({1} trecho(s) · {2}) substituindo o projeto atual ou anexando à sequência?",
    editorConfirmReplace: "Substituir projeto atual",
    editorConfirmAppend: "Anexar à sequência",
    editorProjectDeleteConfirm: "Excluir o projeto salvo '{0}'?",
    editorImportInvalidFile: "Não foi possível importar o projeto: arquivo .iviaiproj.json inválido.",
    editorUndo: "Desfazer (Ctrl+Z)",
    editorRedo: "Refazer (Ctrl+Y)",
    editorSegmentEffectsTitle: "Efeitos do Trecho #{0}",
    editorEffectsBtn: "Velocidade, Direção e Áudio",
    editorResetEffects: "Resetar efeitos",
    editorSpeedLabel: "Velocidade",
    editorDirectionLabel: "Direção",
    editorDirNormal: "Normal",
    editorDirReverse: "Reverso",
    editorDirBoomerang: "Boomerang",
    editorReverseLimitHint: "Máx. {0}s para Reverso / Boomerang",
    editorVolumeLabel: "Volume",
    editorFadeInLabel: "Fade In",
    editorFadeOutLabel: "Fade Out",
    editorTransitionLabel: "Transição",
    editorTransNone: "Corte seco (Nenhuma)",
    editorTransFade: "Crossfade",
    editorTransFadeBlack: "Fade para Preto",
    editorTransWipeLeft: "Wipe Esquerda",
    editorTransWipeRight: "Wipe Direita",
    editorTransSlideLeft: "Deslizar Esquerda",
    editorTransDissolve: "Dissolver",
    editorTransitionDuration: "Duração",
    editorTransitionClamped: "Duração efetiva ajustada para {0}s",
    editorApplyTransitionAll: "Aplicar a todos os cortes",
    editorPreviewReverseNotice: "Reverso / Boomerang toca para frente no preview — aplicado no render",
    editorPreviewVolBoostNotice: "Ganho de volume >100% aplicado no render",
    editorBadgeFade: "Fade",
    editorJumpLastFrame: "Ir para último frame (End)",
    editorCaptureFrame: "Capturar Frame",
    editorCaptureSaveFrames: "Salvar PNG em Saídas (frames/)",
    editorCaptureUseWorkflow: "Usar como Input no Workflow",
    editorCaptureCopy: "Copiar Frame",
    editorCaptureDownload: "Baixar PNG",
    editorFrameSavedToast: "Frame salvo em Saídas: {0}",
    editorFrameCopiedToast: "Frame copiado para a área de transferência",
    editorFrameCopyFailed: "Não foi possível copiar o frame",
    editorSplitAtPlayhead: "Dividir",
    editorSplitHint: "Dividir trecho no ponto atual do playhead",
    editorSplitToast: "Dividido em {0}",
    editorUseVideoInWorkflow: "Usar no Workflow",
    editorNoWorkflowInputSlot: "O workflow ativo não possui campo de entrada compatível para esta mídia.",
    editorWorkflowNoImageSlot: "O workflow ativo não tem slot de imagem",
    editorAddImageBtn: "Adicionar Imagem",
    editorPickImageTitle: "Adicionar Card de Imagem de Saídas",
    editorNoImagesFound: "Nenhuma imagem encontrada em Saídas.",
    editorImageDurationLabel: "Duração (s)",
    editorAddImageToTimeline: "Adicionar Imagem à Sequência",
    editorKenBurnsLabel: "Movimento (Ken Burns)",
    editorKbNone: "Estática",
    editorKbZoomIn: "Zoom In",
    editorKbZoomOut: "Zoom Out",
    editorKbPanLeft: "Pan Esquerda",
    editorKbPanRight: "Pan Direita",
    editorTextOverlayLabel: "Texto / Legenda",
    editorTextPlaceholder: "Digite a legenda ou título…",
    editorTextTop: "Topo",
    editorTextCenter: "Centro",
    editorTextBottom: "Base",
    editorTextSize: "Tam.",
    editorTextBoxOpacity: "Fundo",
    editorTextClear: "Limpar texto",
    editorAudioTrackTitle: "Trilha de Áudio Externa",
    editorAudioPickOutputs: "Escolher de Saídas",
    editorAudioUpload: "Enviar Áudio",
    editorAudioNoFiles: "Nenhum arquivo de áudio encontrado em Saídas.",
    editorAudioDuckingLabel: "Áudio do Vídeo",
    editorAudioOffsetLabel: "Atraso (s)",
    editorAudioLoopLabel: "Loop de áudio",
    editorAudioDisabledGifHint: "Áudio externo desativado ao exportar GIF/WebP.",
    editorHwAccelLabel: "Encoder",
    editorHwAuto: "Auto (GPU se disponível)",
    editorHwCpu: "CPU (libx264)",
    editorAnimatedNoAudioHint: "GIF e WebP são imagens animadas sem trilha de áudio.",
    editorImageBadge: "IMG",
    ctxUseAudioInEditor: "Usar como Trilha de Áudio no Editor",
    editorAudioAddedToast: "Trilha de áudio definida no Editor: {0}",

    librarySortLongest: "Maior duração",
    librarySortShortest: "Menor duração",
    cardInEditor: "No Editor",
    cardAddToEditor: "Adicionar ao Editor de Vídeo",
    cardAlreadyInEditor: "Já está no Editor de Vídeo",
    cardEditableProject: "Projeto .iviaiproj.json editável",
    cardHasAudio: "Contém áudio",
    editorAddedToast: "{0} vídeo(s) adicionado(s) ao Editor de Vídeo",
    editorOpenNow: "Abrir Editor",
    ctxAddToEditor: "Adicionar ao Editor de Vídeo",
    ctxOpenInEditor: "Abrir no Editor de Vídeo",
    ctxCompareWithSelected: "Comparar A/B com selecionado",
    ctxCopyPrompt: "Copiar prompt",
    ctxCopyExpandedPrompt: "Copiar prompt expandido",
    ctxCopyParams: "Copiar parâmetros (JSON)",
    ctxCopyPath: "Copiar caminho do arquivo",
    ctxCopyImage: "Copiar imagem",
    ctxPathCopied: "Caminho do arquivo copiado",
    ctxImageCopied: "Imagem copiada para a área de transferência",
    ctxFilterWorkflow: "Filtrar por este workflow",
    ctxFilterDay: "Filtrar por este dia",
    ctxCollections: "Coleções",
    ctxLoadingMeta: "Carregando metadados…",
    ctxBatchHeader: "{0} itens selecionados",
    ctxBatchAddToEditor: "Adicionar {0} vídeo(s) ao Editor",
    ctxBatchOpenInEditor: "Abrir {0} vídeo(s) no Editor",
    wildcardsManager: "Gerenciador de Wildcards",
    wildcardsManageBtn: "Gerenciar",
    wildcardsSaveSelection: "Salvar como wildcard",
    wildcardsSearchPlaceholder: "Buscar chave…",
    wildcardsSearchContent: "Buscar nos itens",
    wildcardsFilterAll: "Todos",
    wildcardsFilterCustom: "Meus",
    wildcardsFilterOverrides: "Overrides",
    wildcardsFilterGarage: "Garage",
    wildcardsFilterWorkflow: "Workflow",
    wildcardsNew: "Novo",
    wildcardsImport: "Importar",
    wildcardsExport: "Exportar",
    wildcardsInsertPrompt: "Inserir no prompt",
    wildcardsCopyToken: "Copiar token",
    wildcardsTokenCopied: "Copiado",
    wildcardsCustomizeOverride: "Personalizar (Override)",
    wildcardsCloneCustom: "Clonar",
    wildcardsRestoreDefault: "Restaurar padrão",
    wildcardsRename: "Renomear",
    wildcardsDelete: "Excluir",
    wildcardsModeVisual: "Visual",
    wildcardsModeCode: "Código (YAML/TXT)",
    wildcardsGarageNotice: "Sincronizado do ComfyUI-Garage (somente leitura). Clique em Personalizar para criar um override seguro que sobrevive às atualizações.",
    wildcardsOverrideNotice: "Sobrescrevendo padrão do Garage ({0} itens). Restaurar remove seu override e volta ao padrão.",
    wildcardsAddItem: "Adicionar item",
    wildcardsPasteList: "Colar lista",
    wildcardsPastePlaceholder: "Cole um item por linha…",
    wildcardsPasteApply: "Adicionar linhas",
    wildcardsDeduplicate: "Deduplicar",
    wildcardsSortAZ: "Ordenar A–Z",
    wildcardsAiGenerate: "Gerar com IA",
    wildcardsFilterItems: "Filtrar itens…",
    wildcardsUnsaved: "Alterações não salvas",
    wildcardsDiscard: "Descartar",
    wildcardsSave: "Salvar",
    wildcardsSaved: "Salvo",
    wildcardsPlaygroundTitle: "Live Playground",
    wildcardsPlaygroundTemplate: "Template de teste",
    wildcardsPlaygroundCount: "Amostras",
    wildcardsPlaygroundSeed: "Seed (auto)",
    wildcardsPlaygroundReroll: "Sortear",
    wildcardsPlaygroundUnresolved: "Não resolvidos:",
    wildcardsPlaygroundDirtyHint: "Testando versão salva — salve para pré-visualizar edições",
    wildcardsUsedBy: "Usado em",
    wildcardsUsedByNone: "Nenhuma referência encontrada",
    wildcardsNoSelection: "Selecione um wildcard na árvore ou crie um novo.",
    wildcardsCreateTitle: "Criar novo wildcard",
    wildcardsKeyLabel: "Chave do wildcard (ex.: custom/lighting/neon)",
    wildcardsCreateBtn: "Criar",
    wildcardsConfirmDiscard: "Descartar alterações não salvas?",
    wildcardsConfirmDelete: "Excluir wildcard personalizado __{0}__?",
    wildcardsConfirmRestore: "Remover seu override de __{0}__ e restaurar padrão do Garage?",
    wildcardsAiTitle: "Gerador de Wildcards com IA",
    wildcardsAiPromptPlaceholder: "Descreva os itens a gerar (ex.: becos neon noturnos)…",
    wildcardsAiCount: "Quantidade",
    wildcardsAiUseSyntax: "Usar sintaxe {a|b}",
    wildcardsAiRun: "Gerar",
    wildcardsAiAddSelected: "Adicionar {0} selecionados",
    wildcardsAiNeedLlm: "Configure um LLM em Configurações → Prompt Assist para usar geração com IA.",
    wildcardsAiOpenSettings: "Abrir Config. LLM",
    wildcardsImportTitle: "Importar / Exportar Wildcards",
    wildcardsImportChooseFile: "Escolher arquivo .yaml / .txt",
    wildcardsImportNamespace: "Namespace de destino",
    wildcardsImportConflict: "Em caso de conflito",
    wildcardsConflictRename: "Renomear (manter ambos)",
    wildcardsConflictSkip: "Ignorar existentes",
    wildcardsConflictOverwrite: "Sobrescrever",
    wildcardsImportPrefixYaml: "Prefixar chaves YAML com o namespace",
    wildcardsImportRun: "Importar",
    wildcardsExportScope: "Escopo",
    wildcardsExportAllUser: "Todos os meus wildcards",
    wildcardsExportSelectedKey: "Chave selecionada",
    wildcardsExportFormat: "Formato",
    wildcardsExportDownload: "Baixar arquivo",
    wildcardsExpandAll: "Expandir todos",
    wildcardsCollapseAll: "Recolher todos",
    wildcardsFolderToggleHint: "Clique ou clique duplo para expandir/recolher",
  },
};

export function format(template: string, ...args: unknown[]): string {
  return template.replace(/\{(\d+)\}/g, (_, index) => String(args[Number(index)] ?? ""));
}

interface LangCtx {
  lang: Language;
  setLang: (l: Language) => void;
}

export const LangContext = createContext<LangCtx>({ lang: "en", setLang: () => { } });

export const useLang = () => useContext(LangContext);
export const useT = (): Translations => translations[useLang().lang] ?? translations.en;

const PARAM_LABEL_TRANSLATIONS: Record<Exclude<Language, "en">, Record<string, string>> = {
  pt: {
    "global prompt": "Prompt global",
    "segment prompts (one per still, | separated)": "Prompts por cena (um por imagem, separados por |)",
    "seconds per segment (comma list, empty = even split of duration)": "Segundos por cena (lista por vírgula, vazio = divisão igual)",
    "keyframe stills (one per segment, in order)": "Keyframes (um por cena, em ordem)",
    "qwenvl enhance": "Aprimorador QwenVL",
    "enhancer qwenvl": "Aprimorador QwenVL",
    "enhancer preset": "Preset do aprimorador",
    "enhancer preset (i2v/t2v)": "Preset do aprimorador (I2V/T2V)",
    "camera preset": "Preset de câmera",
    "total duration (s)": "Duração total (s)",
    "duration (seconds)": "Duração (segundos)",
    "duration / qwenvl preset": "Duração / preset QwenVL",
    "mode": "Modo",
    "resolution": "Resolução",
    "video style": "Estilo do vídeo",
    "image (optional — omit for t2v)": "Imagem (opcional — omita para T2V)",
    "first / last frame": "Primeiro / último frame",
    "upscale model": "Modelo de upscale",
    "upscale target": "Alvo de upscale",
    "rife 50fps (post)": "RIFE 50fps (pós)",
    "latent upscaler (stage 2)": "Upscaler latente (estágio 2)",
    "video quality (0-100, higher=better)": "Qualidade do vídeo (0-100, maior=melhor)",
    "video format": "Formato de vídeo",
    "video quality (crf, lower=better)": "Qualidade do vídeo (CRF, menor=melhor)",
    "diffusion model": "Modelo de difusão",
    "pass 1 resolution (~0.4 mp draft)": "Resolução Pass 1 (rascunho ~0.4 MP)",
    "pass 2 final resolution": "Resolução final Pass 2",
    "latent upscaler sharpness (1=faithful, 6=sharpest)": "Nitidez do Latent Upscaler (1=fiel, 6=mais nítido)",
    "style lora": "LoRA de estilo",
    "lora model": "Modelo LoRA",
    "lora strength": "Força do LoRA",
    "film grain": "Granulação (Film Grain)",
    "film grain intensity": "Intensidade da granulação",
    "use start frame (i2v / fl2v guide)": "Usar frame inicial (guia I2V / FL2V)",
    "start frame image (frame 0)": "Imagem do frame inicial (frame 0)",
    "use end frame (last frame / fl2v guide)": "Usar frame final (guia Last Frame / FL2V)",
    "end frame image (last frame, frame -1)": "Imagem do frame final (frame -1)",
    "reference images (max 3: <picture 1..3>)": "Imagens de referência (máx. 3: <Picture 1..3>)",
    "reference video (optional: <video 1>)": "Vídeo de referência (opcional: <Video 1>)",
    "reference audio (optional: <audio 1>)": "Áudio de referência (opcional: <Audio 1>)",
  },
  it: {
    "global prompt": "Prompt globale",
    "qwenvl enhance": "Miglioramento QwenVL",
    "enhancer qwenvl": "Miglioramento QwenVL",
    "enhancer preset": "Preset enhancer",
    "enhancer preset (i2v/t2v)": "Preset enhancer (I2V/T2V)",
    "total duration (s)": "Durata totale (s)",
    "duration (seconds)": "Durata (secondi)",
    "mode": "Modalità",
    "resolution": "Risoluzione",
    "video style": "Stile video",
    "video format": "Formato video",
    "video quality (crf, lower=better)": "Qualità video (CRF, minore=meglio)",
  },
  es: {
    "global prompt": "Prompt global",
    "qwenvl enhance": "Mejorador QwenVL",
    "enhancer qwenvl": "Mejorador QwenVL",
    "enhancer preset": "Preset del mejorador",
    "enhancer preset (i2v/t2v)": "Preset del mejorador (I2V/T2V)",
    "total duration (s)": "Duración total (s)",
    "duration (seconds)": "Duración (segundos)",
    "mode": "Modo",
    "resolution": "Resolución",
    "video style": "Estilo de video",
    "video format": "Formato de video",
    "video quality (crf, lower=better)": "Calidad de video (CRF, menor=mejor)",
  },
};

export function localizeParamLabel(rawLabel: string, lang: Language): string {
  if (!rawLabel || lang === "en") return rawLabel;
  const dict = PARAM_LABEL_TRANSLATIONS[lang];
  if (!dict) return rawLabel;
  return dict[rawLabel.trim().toLowerCase()] ?? rawLabel;
}
