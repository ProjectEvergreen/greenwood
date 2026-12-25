type OrderProps = {
  params: {
    "123-id": string;
  };
};

export async function handler(request: Request, { params }: OrderProps): Promise<Response> {
  return new Response(`Order id is => ${params["123-id"]}`);
}
