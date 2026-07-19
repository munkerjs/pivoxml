import { redirect } from "next/navigation";

export const metadata = { title: "Panel" };

export default function PortalIndex() {
  redirect("/portal/products");
}
