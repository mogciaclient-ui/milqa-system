export function GET() {
  return Response.json(
    { service: "milqa", version: "preparation-v2" },
    { headers: { "Cache-Control": "no-store" } },
  );
}
