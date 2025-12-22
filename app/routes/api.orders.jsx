import { json } from "@remix-run/node";
import { authenticate } from "../shopify.server";

export async function loader({ request }) {
  const { admin } = await authenticate.public.appProxy(request);
  const url = new URL(request.url);
  const email = url.searchParams.get('email');

  if (!email) {
    return json({ error: 'Email is required' }, { status: 400 });
  }

  try {
    const response = await admin.graphql(
      `#graphql
        query getOrders($query: String!) {
          orders(first: 50, query: $query) {
            edges {
              node {
                id
                name
                email
                createdAt
                displayFinancialStatus
                displayFulfillmentStatus
                totalPriceSet {
                  shopMoney {
                    amount
                    currencyCode
                  }
                }
                lineItems(first: 25) {
                  edges {
                    node {
                      id
                      title
                      quantity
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
          }
        }
      `,
      {
        variables: {
          query: `email:${email}`
        }
      }
    );

    const data = await response.json();

    if (data.errors) {
      console.error('GraphQL errors:', data.errors);
      return json({ error: 'Failed to fetch orders' }, { status: 500 });
    }

    const orders = data.data.orders.edges.map(edge => edge.node);

    return json({ orders }, {
      headers: {
        'Access-Control-Allow-Origin': '*',
      }
    });

  } catch (error) {
    console.error('Error fetching orders:', error);
    return json({ error: error.message }, { status: 500 });
  }
}
