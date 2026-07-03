export * as schema from "./schema";
export { getDb, withTenant, closeDb } from "./client";
export type { Database } from "./client";
export { encryptSecret, decryptSecret } from "./crypto";
export { getPlatformSettings, updatePlatformSettings, getDecryptedSecret, getActiveAiConfig } from "./settings";
export type { PlatformSettingsView, PlatformSettingsPatch, ActiveAiConfig } from "./settings";
export { listUsersPage, deleteUsers } from "./users";
export type { UsersPageQuery, UserRow } from "./users";
export { MODULES, LIMITS } from "./catalog";
export type { ModuleKey, LimitKey, PackageLimits } from "./catalog";
export {
  createPackage, getPackage, updatePackage, deletePackages,
  listActivePackages, listPackagesPage,
} from "./packages";
export type { PackageRow, PackageInput, PackagesPageQuery } from "./packages";
export { parseTcmbUsdTry, convertUsdToTry, getTryRate } from "./fx";
export { isDiscountActive, priceForCycle } from "./pricing";
export type { CyclePricing } from "./pricing";
export { listSuppliersPage, createSupplier, updateSupplier, deleteSuppliers, getSupplier } from "./suppliers";
export type { SupplierRow, SupplierInput, SuppliersPageQuery, CompanyTypeKind } from "./suppliers";
export { createFeed, updateFeed, getFeed, getFeedAuthPassword, deleteFeeds, listFeedsPage, getFeedSampleCache, setFeedSampleCache, setFeedLastRun, listScheduledFeeds, listScheduledFeedsAdmin, listFeedsForCalendar, setFeedScheduleStatus, getFeedTenant } from "./feeds";
export type { FeedRow, FeedListRow, FeedInput, FeedsPageQuery, FeedSampleCache, ScheduledFeed, ScheduledFeedAdmin, CalendarFeed } from "./feeds";
export * from "./feeds-catalog";
export * from "./feeds-transforms";
export { listMappings, createMapping, updateMapping, deleteMappings } from "./feeds-mappings";
export type { MappingRow, MappingInput, AffixSide } from "./feeds-mappings";
export * from "./feeds-rules-eval";
export {
  listRules, getRule, createRule, updateRule, deleteRules,
  listConditions, createCondition, deleteConditions, getRulesWithConditions,
} from "./feeds-rules";
export type { RuleRow, RuleListRow, ConditionRow, RuleWithConditions, RuleInput, ConditionInput } from "./feeds-rules";
export { upsertFeedProduct, bulkUpsertFeedProducts, markRemovedProducts, getFeedProductTabCounts, listFeedProductsPage, countFeedProducts, getFeedProductFacets, getFeedProduct, getProductHistory, listAllFeedProductsPage, getAllFeedProductFacets, getAllFeedProductTabCounts } from "./feeds-products";
export type { FeedProductRow, FeedProductInput, FeedProductsPageQuery, UpsertResult, BulkUpsertResult, FeedProductFilters, FeedProductFacets, ProductHistoryRow, ProductView, FeedProductTabCounts, PoolProductRow, PoolProductFilters, PoolProductsPageQuery, PoolFacets } from "./feeds-products";
export { getValues, mapProduct, applyRules, applyFinance, dataHash, evaluateProduct, diagnoseProduct } from "./feeds-pipeline";
export type { PField, EvalOutcome, SkipReason, ProductSnapshot, DiagnoseResult, DiagnoseOutcome, MapFieldTrace, RuleTraceEntry } from "./feeds-pipeline";
export {
  createFeedRun, finishFeedRun, addFeedRunEvent, listFeedRuns, listFeedRunEvents, purgeFeedRunsOlderThan,
  updateFeedRunProgress, getLatestFeedRun, listFeedRunEventsPage,
  requestCancelLatestRun, isRunCanceled, listFeedRunsPage, deleteFeedRuns,
} from "./feeds-runs";
export type { FeedRunRow, FeedRunEventRow, RunTrigger, RunStatus, RunEventType, FinishRunPatch, RunEventsPageQuery, FeedRunsPageQuery } from "./feeds-runs";
export { createDevNote, listDevNotes, deleteDevNote, devNotesToMarkdown } from "./devnotes";
export type { DevNoteRow, DevNoteInput, DevNoteFilter } from "./devnotes";
export { createMasterStockCard, updateMasterStockCard, getMscBySourceProduct, getMasterStockCard, listMasterStockCards, listMasterStockCardsPage, bulkCreateMscFromProducts, propagateFeedToMscs, applyFeedDiscountSetting, getMscFacets, getBrandCategoryFacets, searchMscBySku, listPublishedProductLinks, listRemovedPublications } from "./msc";
export type { MscInput, MscRow, MscMarginType, MscPageQuery, MscFilters, MscFacets, BrandCategoryFacets, MscSkuHit, RemovedPublicationRow } from "./msc";
export { createChannel, updateChannel, getChannel, listChannelsPage, deleteChannels, getChannelCredentials, setChannelConnected } from "./channels";
export type { ChannelRow, ChannelInput, ChannelType, ChannelAuthMethod, ChannelCredentials, ChannelsPageQuery } from "./channels";
export { upsertPublication, getPublication, listPublicationsForMsc, listPublishedMscIds, listPublishedMscIdsByFeed, listPublishedMscsRemovedFromFeed, listChannelPublishedProductIds, setPublicationResult, deletePublication } from "./msc-publications";
export type { PublicationRow, PublicationInput, PublicationStatus } from "./msc-publications";
export {
  createNotification, createNotificationsForTenants, listMyNotifications, listMyNotificationsPage,
  unreadNotificationCount, markNotificationRead, markAllNotificationsRead,
} from "./notifications";
export type { NotificationRow, NewNotification, NotificationLevel, NotificationSource } from "./notifications";
export {
  listPricingRules, listActivePricingRules, createPricingRule, updatePricingRule, deletePricingRules,
} from "./pricing-rules";
export type {
  PricingRuleRow, PricingRuleInput, PricingCondition, PricingRuleField, PricingRuleOperator, PricingRuleLogic, PricingRuleEffect,
} from "./pricing-rules";
export { saveAnalysis, getAnalysisForMsc, getAnalysisForFeedProduct } from "./product-analyses";
export type { AnalysisRow, AnalysisResult, SaveAnalysisInput } from "./product-analyses";
export { listMscSources, addMscSource, removeMscSource, setPrimarySource, setSourcePriorities, setMscStrategies } from "./msc-sources";
export type { MscSourceRow } from "./msc-sources";
export { scanMergeCandidates } from "./matching";
export { listPendingMergeSuggestions, pendingMergeCount, rejectMergeSuggestion, acceptMergeSuggestion, listSourceCandidatesForMsc, listMergeSuggestionsPage, rejectMergeSuggestions, acceptMergeSuggestions, acceptAllBarcodeSuggestions } from "./merge-suggestions";
export type { MergeSuggestionRow, SourceCandidateRow, MergeGridRow, MergeGridResult } from "./merge-suggestions";
export {
  listTenantsPage, getTenantAdminDetail, cancelTenantSubscription, adminAssignPackage, setPlatformAdmin,
} from "./tenantsAdmin";
export type { TenantListRow, TenantsPageQuery, TenantAdminDetail, TenantMember } from "./tenantsAdmin";
export {
  createAiModel, updateAiModel, getAiModel, listAiModels, deleteAiModels,
  logAiUsage, getAiTotalCostUsd, listAiUsageRecent, costByModel,
} from "./ai";
export type { AiProviderKind, AiModelRow, AiModelInput, LogAiUsageInput, AiUsageRecentRow, AiCostByModel } from "./ai";
export { getTenantAiSettings, updateTenantAiSettings, getActiveAiConfigForTenant } from "./tenant-ai";
export type { TenantAiSettingsView, TenantAiSettingsPatch } from "./tenant-ai";
export { upsertLegalDocument, getLegalDocument, getPublishedLegalDocument, listLegalDocuments } from "./legal";
export type { LegalDocType, LegalDocumentRow, LegalDocumentInput } from "./legal";
export { upsertMailTemplate, getMailTemplate, listMailTemplates } from "./mail";
export type { MailTemplateRow, MailTemplateInput } from "./mail";
export { createPendingSubscription, activateSubscription, getActiveSubscription, getLatestSubscription, tenantHasModule, getTenantLimit } from "./subscriptions";
export type { SubscriptionRow, CreateSubscriptionInput } from "./subscriptions";
export { createOrder, updateOrderStatus, listOrdersPage } from "./orders";
export type { OrderRow, CreateOrderInput, OrdersPageQuery } from "./orders";
export { upsertCompanyProfile, getCompanyProfile } from "./company";
export type { CompanyProfileRow, CompanyProfileInput } from "./company";
export { listScrapeTargets, getScrapeTarget, createScrapeTarget, updateScrapeTarget, deleteScrapeTarget, setTargetHealth, listScheduledTargets } from "./scrape-targets";
export type { ScrapeTargetRow, ScrapeTargetInput } from "./scrape-targets";
export { listLinksForMsc, addCompetitorLink, deleteCompetitorLink, updateCompetitorLink, listObservations, listLinksForTargetAdmin, recordObservation, listCompetitorLinksForTenant, countTrackedProducts, isMscTracked } from "./competitor-links";
export type { CompetitorLinkRow, CompetitorCompareLink } from "./competitor-links";
export { listRepricingRules, listActiveRepricingRules, createRepricingRule, updateRepricingRule, deleteRepricingRule, setMscReprice } from "./repricing-rules";
export type { RepricingRuleRow, RepricingRuleInput } from "./repricing-rules";
export { logScrapeEvent, listScrapeEvents, deleteScrapeEvents, clearScrapeEvents } from "./scrape-events";
export type { ScrapeEventRow, ScrapeEventKind, ScrapeEventInput } from "./scrape-events";
export { listShippingCarriers, saveShippingCarrier, deleteShippingCarrier, estimateShipping } from "./shipping";
export type { ShippingCarrierRow, ShippingCarrierInput, ShippingTierInput, ShippingExtraInput, ShippingEstimate } from "./shipping";
