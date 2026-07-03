"use client";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Targets } from "./Targets";
import { Rules } from "./Rules";
import { Comparison } from "./Comparison";

export function CompetitorsView() {
  return (
    <Tabs defaultValue="targets">
      <TabsList>
        <TabsTrigger value="targets">Rakip Siteler</TabsTrigger>
        <TabsTrigger value="tracked">Takip Edilen Ürünler</TabsTrigger>
        <TabsTrigger value="rules">Repricing Kuralları</TabsTrigger>
      </TabsList>
      <TabsContent value="targets" className="pt-4"><Targets /></TabsContent>
      <TabsContent value="tracked" className="pt-4"><Comparison /></TabsContent>
      <TabsContent value="rules" className="pt-4"><Rules /></TabsContent>
    </Tabs>
  );
}
