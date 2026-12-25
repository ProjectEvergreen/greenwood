export async function handler(request, { params }) {
  return Response.json({ id: params["product-id"], method: request.method });
}
