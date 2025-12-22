import { authenticate } from "../shopify.server";

export async function loader({ request }) {
  const { admin } = await authenticate.public.appProxy(request);

  const url = new URL(request.url);
  const orderId = url.searchParams.get('orderId');

  if (!orderId) {
    return new Response('Order ID is required', { status: 400 });
  }

  try {
    const response = await admin.graphql(
      `#graphql
        query getOrder($id: ID!) {
          order(id: $id) {
            id
            name
            email
            createdAt
            lineItems(first: 250) {
              edges {
                node {
                  id
                  title
                  currentQuantity
                  variant {
                    sku
                  }
                  originalUnitPriceSet {
                    shopMoney {
                      amount
                      currencyCode
                    }
                  }
                }
              }
            }
          }
        }
      `,
      { variables: { id: orderId } }
    );

    const data = await response.json();

    if (data.errors || !data.data?.order) {
      return new Response('Order not found', { status: 404 });
    }

    const order = data.data.order;
    let csv = 'Product,SKU,Quantity,Unit Price,Currency,Total\n';

    order.lineItems.edges.forEach(({ node }) => {
      const sku = node.variant?.sku || 'N/A';
      const price = node.originalUnitPriceSet.shopMoney.amount;
      const currency = node.originalUnitPriceSet.shopMoney.currencyCode;
      const total = (parseFloat(price) * node.currentQuantity).toFixed(2);

      csv += `"${node.title}","${sku}",${node.currentQuantity},${price},${currency},${total}`;
    });

    return new Response(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="order-${order.name}.csv"`,
        'Cache-Control': 'no-cache'
      }
    });

  } catch (error) {
    console.error('Error generating CSV:', error);
    return new Response('Error generating CSV', { status: 500 });
  }
}
