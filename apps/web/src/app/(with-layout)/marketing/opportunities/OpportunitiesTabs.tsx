"use client";
import React from "react";
import type { OpportunityWeights } from "@velocity/db";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { OpportunitiesClient } from "./OpportunitiesClient";
import { VitrinKurucuClient } from "./VitrinKurucuClient";

export function OpportunitiesTabs({ initialWeights }: { initialWeights: OpportunityWeights }) {
  return (
    <Tabs defaultValue="vitrin" className="space-y-4">
      <TabsList>
        <TabsTrigger value="vitrin">AI Vitrin Kurucu</TabsTrigger>
        <TabsTrigger value="tablo">Fırsat Tablosu</TabsTrigger>
      </TabsList>
      <TabsContent value="vitrin"><VitrinKurucuClient initialWeights={initialWeights} /></TabsContent>
      <TabsContent value="tablo"><OpportunitiesClient initialWeights={initialWeights} /></TabsContent>
    </Tabs>
  );
}
