import { redirect } from "next/navigation";

export const metadata = { title: "Tedarik" };

export default function PurchasingIndex() {
  redirect("/purchasing/orders");
}
