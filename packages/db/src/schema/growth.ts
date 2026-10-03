import {sql} from 'drizzle-orm';
import {pgTable,uuid,text,jsonb,timestamp,numeric,integer,primaryKey,foreignKey,uniqueIndex,index} from 'drizzle-orm/pg-core';
import {tenants} from './foundation';
import {channels} from './channels';
const time=(name:string)=>timestamp(name,{withTimezone:true});
export const growthSites=pgTable('growth_sites',{
 tenantId:uuid('tenant_id').notNull().references(()=>tenants.id,{onDelete:'cascade'}),
 channelId:uuid('channel_id').notNull().references(()=>channels.id,{onDelete:'cascade'}),
 settings:jsonb('settings').notNull().default({}),nextRunAt:time('next_run_at').notNull().defaultNow(),updatedAt:time('updated_at').notNull().defaultNow(),
},t=>({pk:primaryKey({columns:[t.tenantId,t.channelId]})}));
export const growthRuns=pgTable('growth_runs',{
 id:uuid('id').primaryKey().defaultRandom(),tenantId:uuid('tenant_id').notNull(),channelId:uuid('channel_id').notNull(),
 purpose:text('purpose').notNull().default('analysis'),status:text('status').notNull().default('running'),leaseId:uuid('lease_id').notNull().defaultRandom(),leaseUntil:time('lease_until').notNull().default(sql`now()+interval '10 minutes'`),
 snapshot:jsonb('snapshot'),report:text('report').notNull().default(''),error:text('error'),reservedUsd:numeric('reserved_usd',{precision:20,scale:10}).notNull().default('0'),costUsd:numeric('cost_usd',{precision:20,scale:10}),inputTokens:integer('input_tokens').notNull().default(0),outputTokens:integer('output_tokens').notNull().default(0),createdAt:time('created_at').notNull().defaultNow(),updatedAt:time('updated_at').notNull().defaultNow(),
},t=>({site:foreignKey({columns:[t.tenantId,t.channelId],foreignColumns:[growthSites.tenantId,growthSites.channelId]}).onDelete('cascade'),scope:uniqueIndex('growth_runs_scope_idx').on(t.tenantId,t.channelId,t.id),month:index('growth_runs_month_idx').on(t.tenantId,t.channelId,t.createdAt)}));
export const growthProposals=pgTable('growth_proposals',{
 id:uuid('id').primaryKey().defaultRandom(),tenantId:uuid('tenant_id').notNull(),channelId:uuid('channel_id').notNull(),runId:uuid('run_id').notNull(),title:text('title').notNull(),rationale:text('rationale').notNull(),placementAdvice:text('placement_advice').notNull(),status:text('status').notNull().default('draft'),revision:integer('revision').notNull().default(1),spec:jsonb('spec').notNull(),baseline:jsonb('baseline'),result:jsonb('result'),stats:jsonb('stats'),shortcode:text('shortcode'),error:text('error'),appliedAt:time('applied_at'),createdAt:time('created_at').notNull().defaultNow(),updatedAt:time('updated_at').notNull().defaultNow(),
},t=>({run:foreignKey({columns:[t.tenantId,t.channelId,t.runId],foreignColumns:[growthRuns.tenantId,growthRuns.channelId,growthRuns.id]}).onDelete('cascade'),site:index('growth_proposals_site_idx').on(t.tenantId,t.channelId,t.createdAt)}));
