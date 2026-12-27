import { getViewer, noStoreHeaders } from "@/lib/auth";
import { catchRouteError } from "@/lib/api-error";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await getViewer(request);
    if (!viewer) {
      return Response.json(
        { error: "unauthorized" },
        { status: 401, headers: noStoreHeaders },
      );
    }
    return Response.json({ user: viewer }, { headers: noStoreHeaders });
  } catch (error) {
    return catchRouteError(error);
  }
}
