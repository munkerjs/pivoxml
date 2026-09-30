import { beforeEach, expect, it, vi } from 'vitest';
const f=vi.hoisted(()=>({scope:vi.fn(),rows:vi.fn(),decrypt:vi.fn()}));
vi.mock('../src/client',()=>({withTenant:f.scope}));
vi.mock('../src/crypto',()=>({encryptSecret:vi.fn(),decryptSecret:f.decrypt}));
import {getActiveAiConfigForTenant} from '../src/tenant-ai';
const id='11111111-1111-4111-8111-111111111111';
beforeEach(()=>{
  vi.resetAllMocks();
  f.scope.mockImplementation(async(_tenant,fn)=>{const q:any={select:()=>q,from:()=>q,where:()=>q,limit:f.rows};return fn(q);});
  f.decrypt.mockReturnValue('server-only-key');
});
it('uses the selected provider key even if another provider is the default',async()=>{
  f.rows.mockResolvedValueOnce([{activeAiModelId:'default',openaiKeyEnc:'OPENAI',anthropicKeyEnc:'CLAUDE'}]).mockResolvedValueOnce([{isActive:true,provider:'anthropic',modelId:'claude'}]);
  expect(await getActiveAiConfigForTenant('tenant',id)).toEqual({tenantId:'tenant',provider:'anthropic',modelId:'claude',apiKey:'server-only-key'});
  expect(f.decrypt).toHaveBeenCalledWith('CLAUDE'); expect(f.scope).toHaveBeenCalledWith('tenant',expect.any(Function));
});
it.each([{isActive:false,provider:'openai'},{isActive:true,provider:'gemini'},{isActive:true,provider:'unsupported'}])('rejects inactive, unkeyed or unsupported models: %j',async model=>{
  f.rows.mockResolvedValueOnce([{openaiKeyEnc:'KEY'}]).mockResolvedValueOnce([{...model,modelId:'m'}]);
  expect(await getActiveAiConfigForTenant('tenant',id)).toBeNull();expect(f.decrypt).not.toHaveBeenCalled();
});
