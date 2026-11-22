export function GET() {
  return Response.json(
    { build: process.env.NEXT_PUBLIC_BUILD },
    { headers: { "Cache-Control": "no-store" } },
  );
}
