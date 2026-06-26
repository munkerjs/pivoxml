import { redirect } from "next/navigation";

export default function Home() {
  // Auth + tenant access are enforced by middleware; authenticated users land here.
  redirect("/dashboard");
}
