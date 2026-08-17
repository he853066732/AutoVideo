import { StudioDashboard } from "../components/studio-dashboard";
import { getDashboardSnapshot } from "../lib/database";
import { ensureDemoData } from "../lib/seed";

export const dynamic = "force-dynamic";

export default function Home() {
  ensureDemoData();
  return <StudioDashboard initialData={getDashboardSnapshot()} />;
}
