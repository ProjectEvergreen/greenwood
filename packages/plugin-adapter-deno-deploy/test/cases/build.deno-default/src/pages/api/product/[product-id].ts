export async function handler(request: Request, { params }: { params: { "product-id": string } }) {
  return Response.json({ id: params["product-id"], method: request.method });
}
