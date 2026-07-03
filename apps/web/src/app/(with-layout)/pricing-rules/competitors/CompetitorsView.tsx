"use client";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Targets } from "./Targets";
import { Rules } from "./Rules";
import { Comparison } from "./Comparison";
import { Schedule } from "./Schedule";

const vTab = "md:h-auto md:w-full md:flex-none md:justify-start md:px-3 md:py-2";

export function CompetitorsView() {
  return (
    <Tabs defaultValue="tracked" orientation="vertical" className="md:flex-row md:items-start md:gap-4">
      <TabsList className="h-auto w-full flex-wrap justify-start md:sticky md:top-4 md:w-56 md:shrink-0 md:flex-col md:flex-nowrap md:items-stretch">
        <TabsTrigger className={vTab} value="tracked">Takip Edilen Ürünler</TabsTrigger>
        <TabsTrigger className={vTab} value="targets">Rakip Siteler</TabsTrigger>
        <TabsTrigger className={vTab} value="rules">Repricing Kuralları</TabsTrigger>
        <TabsTrigger className={vTab} value="schedule">Çalışma Takvimi</TabsTrigger>
      </TabsList>
      <div className="min-w-0 flex-1">
        <TabsContent value="tracked" className="pt-1"><Comparison /></TabsContent>
        <TabsContent value="targets" className="pt-1"><Targets /></TabsContent>
        <TabsContent value="rules" className="pt-1"><Rules /></TabsContent>
        <TabsContent value="schedule" className="pt-1"><Schedule /></TabsContent>
      </div>
    </Tabs>
  );
}
