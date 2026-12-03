export * as schema from "./schema";
export { getDb, withTenant, closeDb } from "./client";
export type { Database } from "./client";
export { encryptSecret, decryptSecret } from "./crypto";
export { getPlatformSettings, updatePlatformSettings, getDecryptedSecret, getActiveAiConfig, getGoogleAuthConfig } from "./settings";
export type { PlatformSettingsView, PlatformSettingsPatch, ActiveAiConfig, CompanyInfo } from "./settings";
export { listUsersPage, deleteUsers } from "./users";
export type { UsersPageQuery, UserRow } from "./users";
export { listBrandAuthorizations, upsertBrandAuthorization, upsertBrandAuthorizations, deleteBrandAuthorization } from "./brand-authorizations";
export type { BrandAuthorizationRow, BrandAuthorizationInput } from "./brand-authorizations";
export { MODULES, LIMITS, MODULE_GROUPS } from "./catalog";
export type { ModuleKey, LimitKey, PackageLimits, ModuleGroupKey } from "./catalog";
export {
  createPackage, getPackage, updatePackage, deletePackages,
  listActivePackages, listAssignablePackages, listPackagesPage,
} from "./packages";
export type { PackageRow, PackageInput, PackagesPageQuery } from "./packages";
export { getCustomPricing, setCustomPricing, computeCustomMonthlyTry, customQtyToLimits, customSelectionToModules, DEFAULT_CUSTOM_PRICING } from "./custom-pricing";
export type { CustomPricingConfig, CustomPricingDim, CustomPricingModule } from "./custom-pricing";
export { parseTcmbUsdTry, convertUsdToTry, getTryRate, parseTcmbRate, getTcmbRate, getTcmbRates } from "./fx";
export { isDiscountActive, priceForCycle } from "./pricing";
export type { CyclePricing } from "./pricing";
export { listSuppliersPage, createSupplier, updateSupplier, deleteSuppliers, getSupplier, countSuppliers } from "./suppliers";
export type { SupplierRow, SupplierInput, SuppliersPageQuery, CompanyTypeKind } from "./suppliers";
export { createFeed, updateFeed, getFeed, getFeedAuthPassword, deleteFeeds, listFeedsPage, getFeedSampleCache, setFeedSampleCache, setFeedLastRun, listScheduledFeeds, listScheduledFeedsAdmin, listFeedsForCalendar, setFeedScheduleStatus, getFeedTenant, countFeeds } from "./feeds";
export type { FeedRow, FeedListRow, FeedInput, FeedsPageQuery, FeedSampleCache, ScheduledFeed, ScheduledFeedAdmin, CalendarFeed } from "./feeds";
export type { VariantSplitConfig } from "./schema/feeds";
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
export { upsertFeedProduct, bulkUpsertFeedProducts, bulkUpdateVolatileIfExists, markRemovedProducts, getRemovalGuardCounts, getFeedProductTabCounts, listFeedProductsPage, listPoolCategoryCounts, countFeedProducts, getFeedProductFacets, getFeedProduct, getProductHistory, listAllFeedProductsPage, getAllFeedProductFacets, getAllFeedProductTabCounts, productRegistrationDailyForTenant, reconcileFeedMatch, searchFeedProductsForLink, listSupplierLinkSuggestions } from "./feeds-products";
export type { SupplierLinkSuggestion } from "./feeds-products";
export type { FeedProductRow, FeedProductInput, FeedProductsPageQuery, UpsertResult, BulkUpsertResult, FeedProductChange, FieldDiff, FeedProductFilters, FeedProductFacets, ProductHistoryRow, ProductView, FeedProductTabCounts, PoolProductRow, PoolProductFilters, PoolProductsPageQuery, PoolFacets, ProductRegPoint, FeedMatchRow, FeedProductLinkHit } from "./feeds-products";
export { getValues, mapProduct, applyRules, parseFeedPrice, applyFinance, dataHash, evaluateProduct, diagnoseProduct, numStrOrNull, detectNumberFormat, normalizeCurrency, resolveNumberFormat } from "./feeds-pipeline";
export type { PField, EvalOutcome, SkipReason, ProductSnapshot, DiagnoseResult, DiagnoseOutcome, MapFieldTrace, RuleTraceEntry, NumberFormat } from "./feeds-pipeline";
export { getFeedProductFormatOverrides, auditFeedPrices, setFeedFormatByCurrency, setProductNumberFormat, reparseFeedPrices, reparseConverted } from "./feeds-audit";
export type { FeedPriceAudit, AuditCurrencyRow, AuditFlaggedRow, ReparseResult } from "./feeds-audit";
export {
  createFeedRun, finishFeedRun, addFeedRunEvent, addFeedRunEvents, getFeedRun, getRunEventFacets, listFeedRuns, listFeedRunEvents, purgeFeedRunsOlderThan,
  updateFeedRunProgress, getLatestFeedRun, getLastSuccessfulReadCount, getRecentMaxSuccessReadCount, listFeedRunEventsPage,
  requestCancelLatestRun, isRunCanceled, listFeedRunsPage, deleteFeedRuns,
  feedResourceUsageByTenant, feedResourceUsageByFeed,
} from "./feeds-runs";
export type { FeedRunRow, FeedRunEventRow, FeedRunEventInput, RunTrigger, RunStatus, RunEventType, FinishRunPatch, RunEventsPageQuery, RunEventFilters, FeedRunsPageQuery, ResourceUsageRow } from "./feeds-runs";
export { createDevNote, listDevNotes, deleteDevNote, devNotesToMarkdown } from "./devnotes";
export type { DevNoteRow, DevNoteInput, DevNoteFilter } from "./devnotes";
export { createMasterStockCard, updateMasterStockCard, deleteMasterStockCards, softDeleteMscs, siteDeleteMscs, listSiteDeletedMscIds, restoreMscs, purgeMscs, revertMscsToPool, purgeAllTrash, purgeExpiredMscTrash, bulkBumpMscMargin, mscPublishPreflight, type PublishPreflight, getMscBySourceProduct, getMasterStockCard, listMasterStockCards, getMscTaxonomyByIds, listMasterStockCardsPage, listMscCategoryCounts, listAllMscIds, countAllMscIds, bulkCreateMscFromProducts, propagateFeedToMscs, applyFeedDiscountSetting, applyFeedDefaultMarginToMscs, convertFeedFixedZeroToPercent, getMscFacets, suspiciousMscCounts, getBrandCategoryFacets, searchMscBySku, searchMscForDiscover, findMscBySkuOrBarcode, listMscsByIdsOrSkus, listPublishedProductLinks, listPublishedProductLinksForChannel, listMscMarginsForChannel, listChannelWooToMsc, getChannelProductLabels, listRemovedPublications, mscFinanceSummary, mscCountBySupplier, countMscCards, getMscBundle, setMscBundle, listMscIdsWithActiveBundle, linkMscToFeedProduct, sameGtin, refreshManualFxRates, type FeedSourceConflict, bulkSetMscFields, normalizeMscBulkUpdates, searchProducts, type ProductSearchHit } from "./msc";
export type { PropagateResult } from "./msc";
export type { MscInput, MscRow, MscMarginType, MscPageQuery, MscFilters, MscFacets, SuspiciousMscCounts, BrandCategoryFacets, MscSkuHit, MscDiscoverHit, RemovedPublicationRow, MscFinanceSummary, MscBundle, MscBulkField, MscBulkFieldUpdate } from "./msc";
export { createChannel, updateChannel, getChannel, listChannelsPage, deleteChannels, getChannelCredentials, getChannelForWebhook, setChannelConnected, setChannelSettings, channelDashboardStats, countChannels, channelPurposeUsage, listReconcileAutoChannels, MARKETPLACE_TYPES, CHANNEL_PURPOSES, isMarketplaceType } from "./channels";
export type { ChannelRow, ChannelInput, ChannelType, ChannelKind, ChannelPurpose, ChannelAuthMethod, SmartMatchField, ChannelSettings, MpScheduleSetting, ReconcileSummary, ReconcileAutoSettings, ChannelCredentials, ChannelsPageQuery, ChannelDashboardStats } from "./channels";
export { listChannelPublications, getChannelPublicationFacets } from "./msc-publications";
export type { ChannelPublicationRow, ChannelPubFilter, ChannelPubFacets } from "./msc-publications";
export { upsertPublication, getPublication, findPublicationByExternalSku, findPublicationByWooId, movePublicationToMsc, listPublicationsForMsc, listMscPublishTargets, getPublishFilterFacets, listPublishedMscIds, listPublishedMscMatchFields, listChannelPublishedMscIds, listFeedlessPublishedMscIds, listPublishedMscIdsByFeed, listUnsyncedPublishedMscIdsByFeed, markPublicationsPendingSync, markPublicationsPendingContent, markPublicationsPendingFields, listPendingSitePublications, listPendingSyncQueue, listPublishedMscsRemovedFromFeed, reactivateReturnedPublications, listChannelPublishedProductIds, setPublicationResult, setPublicationSynced, completePublicationSync, markPublicationBatchFailed, markPublicationBatchDone, listOpenMpBatchPublications, clearPublicationPending, bumpPublicationSyncAttempt, deletePublication, cleanupChannelDeletedPublications, countChannelPendingSync } from "./msc-publications";
export { getManualSyncSettings, setManualSyncSettings, listTenantsWithManualSync, setManualSyncLastRun, type ManualSyncSettings } from "./manual-sync";
export type { PublicationRow, PublicationInput, PublicationStatus, MscPublishTarget, PublishTargetFilter, PublishFilterFacets, PendingSyncQueueRow } from "./msc-publications";
export {
  createNotification, createNotificationsForTenants, listMyNotifications, listMyNotificationsPage,
  unreadNotificationCount, listUserNotifications, countUserUnread, markNotificationRead, markAllNotificationsRead,
  dismissAllNotifications,
} from "./notifications";
export type { NotificationRow, NewNotification, NotificationLevel, NotificationSource } from "./notifications";
export {
  listPricingRules, listActivePricingRules, createPricingRule, updatePricingRule, deletePricingRules,
} from "./pricing-rules";
export type {
  PricingRuleRow, PricingRuleInput, PricingCondition, PricingRuleField, PricingRuleOperator, PricingRuleLogic, PricingRuleEffect,
} from "./pricing-rules";
export { saveAnalysis, getAnalysisForMsc, getAnalysisForFeedProduct, listAnalysesPage, getAnalysisDetailById } from "./product-analyses";
export type { AnalysisRow, AnalysisResult, SaveAnalysisInput, AnalysisListRow, AnalysisListQuery } from "./product-analyses";
export {
  listTenantsPage, getTenantAdminDetail, getTenantUsage, getPlatformStats, cancelTenantSubscription, adminAssignPackage, updateTenantInfo, setPlatformAdmin, setTenantStatus, getTenantNames,
} from "./tenantsAdmin";
export type { TenantListRow, TenantsPageQuery, TenantAdminDetail, TenantMember, TenantUsage, TenantCompany, AssignPackageOptions, PlatformStats } from "./tenantsAdmin";
export {
  createAiModel, updateAiModel, getAiModel, listAiModels, deleteAiModels,
  logAiUsage, imageBillingSummary, countAiRequestsThisMonth, getAiTotalCostUsd, listAiUsageRecent, listAiUsagePage, costByModel, costByTenant,
  aiUsageDailyForTenant, aiCostByModelForTenant,
} from "./ai";
export { tenantAiUsageReport, listTenantAiUsers } from "./ai";
export type { AiProviderKind, AiModelRow, AiModelInput, LogAiUsageInput, AiUsageRecentRow, AiUsageRow, AiUsagePageQuery, AiCostByModel, AiCostByTenant, AiDailyPoint, TenantAiUsageGroup, TenantAiUsageLog, TenantAiUsageReport } from "./ai";
export { getTenantAiSettings, updateTenantAiSettings, getActiveAiConfigForTenant, getImageProviderKeysForTenant, getOrCreateIndexNowKey, getVisibilityKeysForTenant, getVideoProviderKeysForTenant, type VideoProviderKeys } from "./tenant-ai";
export type { TenantAiSettingsView, TenantAiSettingsPatch, TenantImageProviderKeys, VisibilityKeys } from "./tenant-ai";
export { upsertLegalDocument, getLegalDocument, getPublishedLegalDocument, listLegalDocuments } from "./legal";
export type { LegalDocType, LegalDocumentRow, LegalDocumentInput } from "./legal";
export { upsertMailTemplate, getMailTemplate, listMailTemplates } from "./mail";
export type { MailTemplateRow, MailTemplateInput } from "./mail";
export { createPendingSubscription, activateSubscription, getActiveSubscription, getLatestSubscription, tenantHasModule, getTenantLimit, getTenantLimitOverrides, setTenantLimitOverrides, getTenantPortalAccess, setTenantPortalAccess, getSubscriptionState, upgradeSubscriptionPackage } from "./subscriptions";
export type { SubscriptionState } from "./subscriptions";
export { logAuditEvents, listAuditPage, getAuditActionFacets, deleteAuditLogs, getAuditLogsByIds, markAuditUndone } from "./audit";
export type { AuditRow, AuditChange, AuditEventInput, AuditPageQuery } from "./audit";
export type { SubscriptionRow, CreateSubscriptionInput } from "./subscriptions";
export { createOrder, getOrder, updateOrderStatus, listOrdersPage, listOrdersForTenant } from "./orders";
export type { OrderRow, CreateOrderInput, OrdersPageQuery, TenantOrderRow } from "./orders";
export { upsertOrders, listOrderPoolPage, orderAggregates, orderDailySeries, getOrderWithItems, getOrderFrozenItemCosts, findMscsByExactNames, getOrdersByIds, setOrderPoolStatus, listChannelsForOrderSync, listOrderSyncChannels, orderProfitByChannel, orderProfitBySource, topProductsByProfit, listProductProfitPage, ORDER_DEAD_STATUSES, getOrdersViewSettings, setOrdersViewSettings, listShipDeadlineOrders, listOrderPanelTotalsByNumbers } from "./order-pool";
export type { OrderSourceKind, OrderStatusKind, OrderItemInput, OrderUpsertInput, OrderPoolRow, OrderPoolItemRow, OrderPoolDetailRow, OrderPoolFilters, OrderDailyPoint, ProfitGroupRow, TopProductRow, ProductProfitRow, ProductProfitPage, InsertedOrder, UpsertOrdersResult, OrdersViewSettings } from "./order-pool";
export { listOrderAutomations, getOrderAutomation, createOrderAutomation, updateOrderAutomation, setOrderAutomationEnabled, deleteOrderAutomation, listActiveAutomations, markAutomationFired } from "./order-automations";
export type { OrderAutomationRow, AutomationInput, AutomationCondition, AutomationAction } from "./order-automations";
export { listCustomers, getCustomerDetail } from "./customers";
export type { CustomerRow, CustomerListQuery, CustomerListFilters, CustomerOrderRow, CustomerSite } from "./customers";
export { upsertSiteCustomers, pruneSiteCustomers, siteCustomersSyncedAt } from "./site-customers";
export type { SiteCustomerInput } from "./site-customers";
export { getCustomerTiersRaw, setCustomerTiersRaw } from "./customer-tiers";
export { upsertCompanyProfile, getCompanyProfile } from "./company";
export type { CompanyProfileRow, CompanyProfileInput } from "./company";
export { listScrapeTargets, getScrapeTarget, createScrapeTarget, updateScrapeTarget, deleteScrapeTarget, setTargetHealth, listScheduledTargets, setScrapeTargetLastRun } from "./scrape-targets";
export type { ScrapeTargetRow, ScrapeTargetInput } from "./scrape-targets";
export { normalizeBlogTitle, listBlogPlans, getBlogPlan, createBlogPlan, updateBlogPlan, deleteBlogPlan, setBlogPlanRun, listScheduledBlogPlans, listBlogPlansAdmin, listGeneratedTitles, isGeneratedTitleUsed, logGeneratedPost } from "./blog-plans";
export type { BlogPlanRow, BlogPlanInput, BlogPlanAdminRow } from "./blog-plans";
export { listLinksForMsc, addCompetitorLink, deleteCompetitorLink, updateCompetitorLink, listObservations, listLinksForTargetAdmin, recordObservation, listCompetitorLinksForTenant, countTrackedProducts, isMscTracked, listRecentObservations } from "./competitor-links";
export type { CompetitorLinkRow, CompetitorCompareLink } from "./competitor-links";
export { recordPlatformSnapshot, listOurStoreHints, listCompetitorPositions, upsertCompetitorPositions, pruneCompetitorPositions } from "./competitor-positions";
export type { CompetitorPositionRow, PlatformOffer, PositionInput } from "./competitor-positions";
export { listRepricingRules, listActiveRepricingRules, createRepricingRule, updateRepricingRule, deleteRepricingRule, clearOrphanReprices, setMscReprice, setMscRepriceSites, listTrackedMscIds, listRepriceLinks, listSitePublicationsForMscs } from "./repricing-rules";
export type { RepricingRuleRow, RepricingRuleInput, RepriceLinkRow, SitePubRow } from "./repricing-rules";
export { logScrapeEvent, listScrapeEvents, deleteScrapeEvents, clearScrapeEvents } from "./scrape-events";
export type { ScrapeEventRow, ScrapeEventKind, ScrapeEventInput } from "./scrape-events";
export { listShippingCarriers, saveShippingCarrier, deleteShippingCarrier, estimateShipping, estimateCheapestExVat } from "./shipping";
export type { ShippingCarrierRow, ShippingCarrierInput, ShippingTierInput, ShippingExtraInput, ShippingExtraKind, ShippingEstimate } from "./shipping";
export { saveCarrierIntegration, getCarrierIntegrationMasked, getCarrierForShipping, listShippingEnabledCarriers, createOrderShipment, getOrderShipment, listOrderShipments, setOrderCargoInfo } from "./shipping-integration";
export type { CarrierIntegrationInput, CarrierIntegrationMasked, CarrierForShipping, ShippingCarrierOption, OrderShipmentInput, OrderShipmentRow } from "./shipping-integration";
export { listCustomFields, createCustomField, updateCustomField, deleteCustomField } from "./custom-fields";
export type { CustomFieldRow, CustomFieldInput } from "./custom-fields";
export { listVisibilityTargets, getVisibilityTarget, createVisibilityTarget, countVisibilityTargets, updateVisibilityTarget, deleteVisibilityTarget, setVisibilityLastRun, listVisibilityPrompts, addVisibilityPrompts, updateVisibilityPrompt, deleteVisibilityPrompt, createVisibilityRun, insertVisibilityResults, finishVisibilityRun, listVisibilityRuns, getLatestRunResults, visibilityTrend, listScheduledVisibilityTargets, topCategoriesForChannel, pickCategoryNames } from "./ai-visibility";
export type { VisibilityTargetRow, VisibilityPromptRow, VisibilityRunRow, VisibilityResultRow, VisibilityTrendPoint } from "./ai-visibility";
export { createAnalysisRun, bumpAnalysisRunProgress, insertAnalysisItems, finishAnalysisRun, listAnalysisRuns, getAnalysisRun, listAnalysisItemsPage, getAnalysisItemFacets, listPoolProductsForAnalysis, countUnanalyzedPoolProducts } from "./product-analysis-runs";
export type { AnalysisVerdict, AnalysisRunRow, AnalysisItemRow, AnalysisPoolProduct, AnalysisItemsQuery } from "./product-analysis-runs";
export { clearReconcileItems, insertReconcileItems, SITE_ONLY_PENDING, SITE_ONLY_ADOPTABLE, linkExistingAdoptions, listReconcileItemsPage, listReconcileItemsForTenant, getReconcileScanDates, getReconcileItemsMeta, getReconcileAgg, recomputeReconcileFromPool, applyNameSimilarity, listMatchCandidates, resolveReconcileMatch, RECONCILE_NAME_SIM_MIN } from "./channel-reconcile";
export type { ReconcileItemInput, ReconcileItemRow, ReconcileQuery, ReconcileFilter, ReconcileAgg, MatchCandidate, MatchResolveView, MatchResolveAction } from "./channel-reconcile";
export { adoptReconcileBatch, getAdoptStats, undoAdoption, listAdoptedForSyncPage, getAdoptedGateStats, setAdoptedGates, setAdoptedSiteContent, adoptSiteOnlyAsManual, countSiteOnlyManualAdoptions, undoAllSiteOnlyManualAdoptions } from "./channel-adopt";
export type { AdoptBatchResult, AdoptStats, AdoptedSyncRow, AdoptedGateStats, AdoptedSiteContent, SiteOnlyManualOpts } from "./channel-adopt";
export { listCatalog, listCategoryTree, listAllCatalog, addCatalogItem, saveCategoryOrder, deleteCatalogItem, deleteCategorySubtree } from "./product-catalog";
export type { ProductCatalogKind, CatalogItem, CatalogNode, CatalogOption, CatalogSets } from "./product-catalog";
export { insertSyncLogs, listSyncLogsPage, listChannelSyncFeed, deleteSyncLogs, clearSyncLogs, purgeChannelSyncLogsOlderThan } from "./sync-logs";
export type { SyncLogInput, SyncLogRow, SyncLogAction, SyncLogSource, SyncLogFilter, ChannelSyncFeedRow } from "./sync-logs";
export {
  listSupplierActivities, addSupplierActivity, toggleSupplierActivityDone, deleteSupplierActivity, countOpenSupplierTasks,
  ACTIVITY_TYPES, ACTIVITY_LABEL,
} from "./supplier-crm";
export type { ActivityType, SupplierActivityRow, SupplierActivityInput } from "./supplier-crm";
export { listCommissions, upsertCommission, bulkSetCommissions, bulkAddCommissionCategories, deleteCommission, deleteCommissions, setCommissionRateForIds, findCommissionRate } from "./marketplace-commissions";
export type { CommissionRow, CommissionInput } from "./marketplace-commissions";
export { getSmtpSettings, getSmtpCredentials, saveSmtpSettings } from "./smtp-settings";
export type { SmtpSettingsRow, SmtpSettingsInput, SmtpCredentials } from "./smtp-settings";
export {
  createPurchaseOrder, listPurchaseOrdersPage, getPurchaseOrder, setPurchaseOrderStatus,
  receivePurchaseOrder, deletePurchaseOrder, purchasingStats, listReorderSuggestions, searchMscForPurchase,
  getPurchasingSettings, savePurchasingSettings, setPurchasingAutoLastRun, listTenantsWithAutoProcurement, mscIdsInOpenPOs,
  updateDraftPurchaseOrder, getGoodsReceipts, setPurchasePayment, listSupplierBalances, approvePurchaseOrder, getSupplierScorecard,
  PO_STATUSES, PO_STATUS_LABEL, PAYMENT_LABEL,
} from "./purchasing";
export type {
  PurchaseOrderStatus, PoItemInput, PoInput, PurchaseOrderRow, PurchaseOrderItemRow,
  PurchaseOrderDetail, PoQuery, PoFilter, ReorderSuggestion, PurchaseSearchRow,
  PurchasingSettings, PurchasingSettingsInput, GoodsReceiptRow, PaymentStatus, SupplierBalance, SupplierScorecard,
} from "./purchasing";
export {
  createShop, listShops, getShop, updateShop, resetShopPassword, countShops, getShopBySupplierUser, getShopDashboardStats,
  getPortalConfig, setPriceVatMode, listShopCatalog, addShopCatalog,
} from "./supplier-portal";
export type { ShopInput, ShopRow , ShopDashboardStats } from "./supplier-portal";
export {
  upsertSupplierProduct, listSupplierProducts, getSupplierProduct, getSupplierProductByMsc, getSupplierProductFacets, updateSupplierProduct,
  countSupplierProducts, listReviewQueue, listAllShopProducts, takeIntoCatalog, rejectSupplierProduct, syncShopProductsToMsc, shopCostExVat, SHOP_DEFAULT_VAT,
  setDiscoverable, listDiscoverProducts, listDiscoverCategories, getDiscoverDetail, getDiscoverProductForOrder,
  publishDiscoverListing, listDiscoverListings, removeDiscoverListing, getDiscoverCatalogForOrder, decrementDiscoverListingStock,
  lookupProductByBarcode, LIMIT_ERROR,
} from "./supplier-products";
export type { SupplierProductInput, SupplierProductRow, ShopProductPoolRow, SupplierProductFilter, DiscoverProductRow, DiscoverDetailRow, DiscoverListingRow, BarcodeLookup } from "./supplier-products";
export {
  findShopsForBarcode, getSupplierUserId, createSupplierOrder, listShopOrders, listSupplierOrdersForTenant,
  approveShopOrder, rejectShopOrder, shipShopOrder, cancelSupplierOrder, placeDiscoverOrder, listMyDiscoverPurchases,
  tenantApproveCatalogOrder, tenantShipCatalogOrder, bulkSetOrderStatus, bulkDeliverOrders, listDeliveredOrdersForSummary,
} from "./supplier-orders";
export type { ShopForBarcode, SupplierOrderInput, SupplierOrderRow, DeliveredSummaryRow } from "./supplier-orders";
export { touchUserActivity, listActiveSessions, pruneUserActivity } from "./activity";
export type { ActiveSessionRow } from "./activity";
export {
  createExportFeed, updateExportFeed, deleteExportFeeds, listExportFeeds, getExportFeed,
  addExportItems, updateExportItemMargin, removeExportItems, listExportItems, listExportItemsWithMsc,
  listMscForExportRules, EXPORT_RULE_FIELDS, EXPORT_RULE_OPS, EXPORT_RULE_MAX,
  listMscIdsBySourceProducts, listExportsToRegenForFeed, rotateExportToken, getExportGeneratedXml,
  listFeedsForExportPicker, listMscIdsByFeed,
  saveGeneratedXml, getExportXmlByToken, listScheduledExportFeeds, setExportLastRun,
  listSubscriptionsForMailCron, markSubscriptionMailSent,
} from "./export-feeds";
export type { ExportFeedRow, ExportFeedInput, ExportField, ExportCurrency, ExportItemRow, SubscriptionMailRow, ExportRules, ExportRuleCondition, ExportFeedPickOption } from "./export-feeds";
export { getOpportunityWeights, updateOpportunityWeights, DEFAULT_OPPORTUNITY_WEIGHTS, getOpportunityCategories, getOpportunityCategoryBounds, listPotentialProductsPage, getPotentialProductFacets, sellabilityScoreSql } from "./opportunities";
export type { OpportunityWeights, OpportunityCategory, OpportunityCategoriesQuery, PotentialProductRow, PotentialProductsQuery, OppMarginType } from "./opportunities";
export { getAutoStockSetting, updateAutoStockSetting, runAutoStockToPending, revertAutoStockForTenant, DEFAULT_AUTO_STOCK } from "./auto-stock";
export type { AutoStockSetting } from "./auto-stock";
export * from './seo-types';
export * from './seo';

export { splitPricingRulesForSite } from "./pricing-rule-site-split";
export type { PricingRuleSiteSplitInput } from "./pricing-rule-site-split";
export { listOrphanSiteProducts, assertOrphanSiteProduct, bindOrphanSiteProduct, deleteOrphanSiteProduct, type OrphanSiteRow, type OrphanCandidate, type OrphanLiveProduct } from "./channel-orphans";

export { listExhaustedManualStocks, type ExhaustedManualStockRow } from "./manual-stock";
export * from "./sync-monitor";

export * from "./assistant-chat";
export * from "./assistant-tools";
export * from "./assistant-tool-types";
export * from "./assistant-quota";

export type { AssistantAttachment, AssistantTurnContext } from "./assistant-context";

export * from "./excel-management";

export { listSelectedWooPublications, bulkSetPublicationManualStock, listManualStockTargets } from "./msc-publications";

export * from "./growth";
export * from "./site-feeds";
export * from "./msc-temp-changes";
export * from "./dashboard-overview";
export { listAiConnections, saveAiConnection, deleteAiConnection, getAiConnectionSecret, getCloudflareAiCreds, getAiRouting, saveAiRouting, resolveAiRoute, sanitizeRouting, implicitRoute, AI_GROUPS } from "./tenant-ai-connections";
export type { AiGroup, AiRouteStep, AiRouting, AiConnModel, AiConnectionView, AiConnectionInput } from "./tenant-ai-connections";
export * from "./msc-orders";
export { categoryPathCond, normCategorySql, type CategoryCount } from "./category-path";
export { insertStudioImage, listStudioImages, markStudioImagesApplied, deleteStudioImage, getStudioDefaults, setStudioDefaults, categoryMaxDimension, listCategoryPeers, type StudioImageRow } from "./studio-images";
export { listBannerTemplates, getBannerTemplate, createBannerTemplate, updateBannerTemplate, deleteBannerTemplate, insertBanner, listBanners, deleteBanner, type BannerTemplateRow, type BannerRow } from "./banners";
export {
  listTermSources, getTermHashes, upsertTerms, pruneTerms, getTerms, candidatePairs, upsertLinks, deleteStaleLinks, listTermIds, getTermsByBrands, listAiPending, setAiVerdicts,
  listAcceptedEdges, getProductInfo, replaceGroups, getCompetitionState, listCompetitionGroupsPage, competitionSummary, getCompetitionGroup, findCompetitionGroupIdForMsc,
  setCompetitionDecision, rejectMemberFromGroup, listCompetitionTenants, getCompetitionSettings, saveCompetitionSettings, listCompetitionTenantSettings,
  DEFAULT_COMPETITION_SETTINGS, type CompetitionSettings,
  mscSalesSince, searchPoolProducts, getPoolProduct, suggestEquivalents, addManualMatches, listManualMatches, getPriceTrends, listPendingPairs, decidePairs, pendingPairCounts,
  type PoolProductHit, type PriceTrend, type PendingPair, type PendingMode,
  type TermSourceRow, type TermRow, type CandidatePair, type GroupWrite, type CompetitionGroupRow, type CompetitionFilters, type CompetitionSummary,
  type CompetitionMemberDetail, type CompetitionLinkDetail,
} from "./competition";
export {
  listDiscoveryProducts, patchTargetDiscovery, listTrackedLinksForTarget, setLinkLastmods, getSuggestionSkipKeys, replaceTargetSuggestions,
  listCompetitorSuggestions, setSuggestionsStatus, listSuggestionIds, suggestionCounts, listWatchTargets, setTargetLastWatch, getPendingSuggestionsByIds, claimTargetsNeedingDiscovery,
  mergeTargetSuggestions, listSuggestionsToVerify, getDiscoveryProductsByIds, saveSuggestionCheck, suggestionVerifyStats, listTargetsNeedingVerify,
} from "./competitor-discovery";
export type { TrackedLink, SuggestionWrite, CompetitorSuggestionRow, SuggestionFilters, SuggestionMatchWrite, SuggestionCheck } from "./competitor-discovery";
export { getDailyTaskCounts } from "./daily-tasks";
export { listProductWatchEvents } from "./product-watch";
export { listStrayCheckChannels, listRemovedButOpen, listUnlinkedOpen, linkStrayAsRemoved } from "./site-stray";
export type { StrayCheckChannel, RemovedOpenRow, UnlinkedOpenRow } from "./site-stray";
export { listRepricedOrders } from "./repriced-orders";
export { listContentExportRows } from "./content-export";
export type { ContentExportRow } from "./content-export";
export type { RepricedOrderRow } from "./repriced-orders";
export type { ProductWatchEvent, ProductWatchKind } from "./product-watch";
export type { DailyTaskCounts } from "./daily-tasks";
export { listCompatSourceCards, saveCompatSuggestions, listCompatGroups, getCompatGroup, decideCompatGroup, upsertManualCompatGroup, compatPushTargets, markCompatPushed, listCompatAnchorsForPush, listCompatForCard, rejectCompatItem, listCompatGroupsByAnchors, compatAnchorsAmong } from "./compat";
export type { CompatStatus, CompatSourceCard, CompatSuggestionInput, CompatGroupRow, CompatListQuery, CompatItemRow, CompatGroupDetail, CompatPushTarget } from "./compat";
export {
  listCompatCategoryCounts, listCompatCategoryMap, saveCompatMapSuggestions, upsertCompatMapRow, setCompatMapStatus, deleteCompatMapRows,
  listCompatAiCards, getCompatAiScanHashes, saveCompatAiScan, saveAiCompatGroup, getCompatAiState, saveCompatAiSettings, setCompatAiRun,
  listCompatAiTenantSettings, DEFAULT_COMPAT_AI_SETTINGS,
} from "./compat-ai";
export type { CompatMapRow, CompatMapInput, CompatMapStatus, CompatAiCardRow, CompatAiSettings } from "./compat-ai";
export { listStoreBuilderCards, countStoreBuilderCards } from "./store-builder";
export type { StoreBuilderSelection, StoreBuilderCard } from "./store-builder";
export {
  affiliateSlug, listAffiliatePlatforms, saveAffiliatePlatform, deleteAffiliatePlatform, findOrCreateAffiliatePlatform,
  listAffiliateCategories, saveAffiliateCategory, deleteAffiliateCategory, ensureAffiliateCategoryPath,
  listAffiliateBrands, saveAffiliateBrand, deleteAffiliateBrand, ensureAffiliateBrand,
  listAffiliateProducts, getAffiliateProduct, createAffiliateProduct, saveAffiliateScrape, updateAffiliateProduct, deleteAffiliateProduct,
  setAffiliateReviewSelected, deleteAffiliateReview,
  getAffiliateSettings, getAffiliateScraperConfig, saveAffiliateSettings, addAffiliateScrapeUsage,
  listAffiliatePublications, getAffiliatePublication, saveAffiliatePublication, affiliateCategoryChain,
  listAffiliateContents, listAffiliateContentIndex, getAffiliateContent, saveAffiliateContent, deleteAffiliateContent,
  recordAffiliateClick, affiliateClickStats, listAffiliateRefreshTenants, listAffiliateProductsToRefresh, markAffiliateUnavailable,
  getAffiliateTrendSnapshot, saveAffiliateTrendSnapshot, affiliateAsinsFor,
  listAffiliateTrendSearches, saveAffiliateTrendSearch, deleteAffiliateTrendSearch,
  getAffiliateApiConfig, listAffiliateOffers, linkAffiliateOffer, unlinkAffiliateOffer, setAffiliatePrimary, suggestAffiliateOffers,
  affiliatePlatformOfMarketplace,
} from "./affiliate";
export type {
  AffiliatePlatformRow, AffiliateReviewRow, AffiliateProductStatus, AffiliateScrapeStatus, AffiliatePlatformInput, AffiliateCategoryRow,
  AffiliateCategoryInput, AffiliateBrandRow, AffiliateBrandInput, AffiliateProductListRow, AffiliateProductRow, AffiliateProductDetail,
  AffiliateScrapeData, AffiliateReviewInput, AffiliateScrapeMode, AffiliateSettingsView, AffiliateScraperConfig,
  AffiliatePublicationStatus, AffiliatePublicationRow, AffiliatePublicationListRow, AffiliateContentKind, AffiliateContentRow, AffiliateClickStats, AffiliateTrendSnapshot, AffiliateTrendSearchRow,
  AffiliateApiConfig, AffiliateSettingsInput, AffiliateOffer, AffiliateOfferSuggestion,
} from "./affiliate";
export type { AffiliateVideo, AffiliateOwnVideo, AffiliateSpec, AffiliateInsightAspect, AffiliateReviewInsights, AffiliateTrendItem } from "./schema/affiliate";
export {
  listAffiliateProductsPage, listAffiliateProductIds, getAffiliateProductBriefs, bulkUpdateAffiliateProducts, getAffiliateListFacets,
  listAffiliateCategoriesPage, listAffiliateCategoryIds, listAffiliateBrandsPage, listAffiliateBrandIds,
  listAffiliatePublicationsPage, listAffiliatePublicationPairs, listAffiliatePublicationIds,
  listAffiliateContentsPage, listAffiliateContentIds, getAffiliateContentKeys,
} from "./affiliate-lists";
export type {
  AffiliateSort, AffiliatePageQuery, AffiliateProductFilters, AffiliateProductGridRow, AffiliateProductBrief, AffiliateListFacets,
  AffiliateCategoryFilters, AffiliateCategoryGridRow, AffiliateBrandFilters, AffiliateBrandGridRow,
  AffiliatePublicationFilters, AffiliatePublicationGridRow, AffiliateContentGridKind, AffiliateContentFilters, AffiliateContentGridRow,
} from "./affiliate-lists";
export {
  getAffiliateArticle, saveAffiliateArticle, deleteAffiliateArticle, listAffiliateArticlePublications, getAffiliateArticlePublication,
  saveAffiliateArticlePublication, affiliateWooIdsFor, patchAffiliateArticleOptions, findAffiliateArticlesByVideoJob,
  listAffiliateArticlesForProduct, listRelatedArticleLinks,
} from "./affiliate-articles";
export type {
  AffiliateArticleKind, AffiliateArticleRow, AffiliateArticlePublicationRow, AffiliateArticlePublicationStatus, AffiliateArticleInput,
  AffiliateArticlePublicationView, AffiliateArticleBrief,
} from "./affiliate-articles";
export type { MscVideo } from "./schema/feeds";
export {
  createProductVideoJob, getProductVideoJob, listProductVideoJobs, saveProductVideoScript, queueProductVideoJob, startProductVideoJob,
  setProductVideoProgress, finishProductVideoJob, failProductVideoJob, cancelProductVideoJob, deleteProductVideoJob, productVideoSpendThisMonth,
  listProductVideoJobsFor, productVideoJobOwner, getAffiliateOwnVideos, setAffiliateOwnVideos,
  type ProductVideoJobRow, type ProductVideoOwner,
} from "./product-videos";
export type { ProductVideoOptions, VideoLook, VideoCompanion, ProductVideoScript, VideoScene, VideoVisual, ProductVideoOutput, ProductVideoProgress, ProductVideoStatus, VideoVoiceProvider, VideoAiClipMode } from "./schema/product-videos";
export * from "./msc-color-variants";
export * from "./msc-variant-parents";

export {
  listAutopilots, getAutopilot, createAutopilot, updateAutopilot, deleteAutopilot, setAllAutopilotsStatus, startAutopilotRun, bumpAutopilotRun, logAutopilotEvent,
  finishAutopilotRun, autopilotMonthUsage, upsertAutopilotCandidates, listAutopilotItems, updateAutopilotItem, countAutopilotItems, countAutopilotPublishedSince,
  listAutopilotBlogItems, markAutopilotItemsInArticle, retryAutopilotErrors, listRecentAutopilotRuns, listAutopilotItemsForView, listDueAutopilots,
} from "./affiliate-autopilot";
export type {
  AutopilotRow, AutopilotRunRow, AutopilotItemRow, AutopilotListRow, AutopilotEvent, AutopilotItemStatus, AutopilotStatus, AutopilotCandidateInput,
} from "./affiliate-autopilot";

export {
  getGoogleAdsView, getGoogleAdsConfig, getGoogleAdsClient, saveGoogleAdsSettings, saveGoogleAdsRefreshToken, setGoogleAdsError, disconnectGoogleAds,
  getSocialAppView, getSocialAppCredentials, saveSocialApp, upsertSocialAccount, listSocialAccounts, getSocialAccountTokens, updateSocialAccountTokens, setSocialAccountError, deleteSocialAccount,
  findSocialPost, saveSocialPost, listSocialPosts,
} from "./integrations-social";
export type { GoogleAdsView, GoogleAdsConfig, SocialPlatform, SocialAppView, SocialAccountView, SocialPostRow } from "./integrations-social";
export { capitalizeWordsTR, titleWordTR, alignNameToBrand, applyNameWordFixes, suggestIFix } from "./feeds-name-case";
export { listNameCaseSuggestions, applyNameCaseFixes, ignoreNameCaseWords, unignoreNameCaseWords, getNameCaseSettings, buildNameCaseSuggestions, type NameCaseSuggestion, type NameCaseSettings } from "./name-case";
export * from "./sales-analytics";
export { listPendingMscIdsForChannel } from "./msc-publications";
export { searchChannelProductPicks, getChannelProductPicks, type ChannelProductPick } from "./channel-product-picks";
export { setMpStoreBuybox, listMpScheduledChannels, listMpStoreStrongSuggestions, getMpStoreProduct, claimMpStoreSync, upsertMpStoreProducts, finishMpStoreSync, getMpStoreSync, listDueMpStoreChannels, listMpStoreGrid, getMpStoreSummary, listMpBuyboxCandidates, setMpAutoPrices, touchMpAutoNotes, clearMpAutoPrices, countMpAutoPrices, findMpStoreMscByTitle, listMpCreateCandidates, setMpMarkups, listMpMatchedPrices, listMpHealthRows, countMpAdoptable, adoptMpStoreAsManual, type MpAdoptFilter, type MpCreateCandidate, type MpMatchedPrice, type MpHealthRow } from "./mp-store";
export type { MpStoreBuyboxInput, MpBuyboxFilter, MpMatchKind, MpStoreStatus, MpStoreProductInput, MpStoreSyncState, MpStoreLink, MpStoreRow, MpStoreFilter, MpStoreSummary, MpBuyboxCandidate } from "./mp-store";
export {
  getSearchConsoleView, getSearchConsoleClient, getSearchConsoleConfig, saveSearchConsoleClient, saveSearchConsoleRefreshToken, setSearchConsoleError,
  disconnectSearchConsole, listGscSiteRows, saveGscSite, removeGscSite, claimGscSite, finishGscSite, replaceGscRows, pruneGscRows, listDueGscSites, getGscSummary,
  replaceGscProductPages, gscPagesStale, listGscProductPages, gscPageAggregates, gscQueriesForPages, getGscSyncedThrough, gscPageQueryTotals, setGscProductStats, getMscSearchQueries,
  claimGscInspect, listGscInspectTargets, saveGscInspections, finishGscInspect, setGscInspectCap, listDueGscInspections, listGscIndexRows,
} from "./search-console";
export type { SearchConsoleView, SearchConsoleConfig, GscSiteRow, GscSiteClaim, GscRowInput, GscTotals, GscTopRow, GscSummary, GscProductPageInput, GscProductPageRow, GscPageAggRow, GscQueryRow, GscPqRow, GscProductStat, MscSearchQuery, GscInspectClaim, GscInspectTarget, GscInspectionSave, GscIndexDbRow } from "./search-console";
export { setMscPrintSource, getMscPrintSource, addMscPrintFile, removeMscPrintFile, findTenantPrintFile, getMscPrintSources, type MscPrintSource, type MscPrintFileRef } from "./msc-print-source";
export { getMscPersonalization, setMscPersonalization, getMscBulkOrder, setMscBulkOrder, type MscPersonalizationConfig, type MscBulkOrderConfig } from "./msc-personalization";
export { getSerpView, saveSerpSettings, getSerpConfig, setSerpError, reserveSerpCredit, releaseSerpCredit, getCachedSerp, saveSerpResult, type SerpView } from "./serp";
export { getSiteHealth, claimSiteHealth, finishSiteHealth, listDueSiteHealth, siteHealthContent, siteHealthIssueMscIds, type SiteHealthRecord, type SiteHealthContent, type SiteHealthContentKey } from "./site-health";
export { getSeoAutopilot, saveSeoAutopilot, approveSeoAutopilotTrial, resetSeoAutopilotTrial, listDueSeoAutopilots, markSeoAutopilotRun, seoAutopilotPlans, pickSeoAutopilotMscIds, seoAutopilotBacklog, SEO_AUTOPILOT_RANKS, type SeoAutopilotRecord, type SeoAutopilotPlanBrief } from "./seo-autopilot";
export { listSeoDuplicateCards, listSeoSupplierSuggestions, type SeoDupCardRow, type SeoSupplierSuggestion } from "./seo-duplicates";
export { getBlogAutopilot, saveBlogAutopilot, listDueBlogAutopilots, claimBlogAutopilot, finishBlogAutopilot, pickBlogAutopilotProduct, logBlogAutopilotPost, listBlogAutopilotPosts, type BlogAutopilotRecord, type BlogAutopilotCandidate, type BlogAutopilotPostRow } from "./blog-autopilot";
export { seoDashboardTraffic, type SeoTraffic, type SeoTrafficPeriod, type SeoQueryStat } from "./seo-dashboard";
export { getPagespeedView, savePagespeedKey, getPagespeedKey, setPagespeedError, type PagespeedView } from "./pagespeed";
export * from "./print-hunter";
