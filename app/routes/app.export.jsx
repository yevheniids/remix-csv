import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import Papa from 'papaparse';

export const loader = async ({ request }) => {
  const { admin, session } = await authenticate.admin(request);
  const allOrders = [];
  let hasNextPage = true;
  let cursor = null;
  const shopDomain = session.shop.replace('.myshopify.com', '');

  const extractOrderId = (gid) => {
    const match = gid?.match(/\/Order\/(\d+)/);

    return match ? match[1] : '';
  };

  const getOrderAdminUrl = (orderId) => {
    const numericId = extractOrderId(orderId);

    return `https://admin.shopify.com/store/${shopDomain}/orders/${numericId}`;
  };

  while (hasNextPage) {
    const response = await admin.graphql(`
      query getAllOrders($first: Int, $after: String) {
        orders(
          first: $first
          after: $after
          sortKey: CREATED_AT
          reverse: true
        ) {
          nodes {
            id
            name
            createdAt
            totalPriceSet {
              shopMoney {
                amount
                currencyCode
              }
            }
            displayFulfillmentStatus
            displayFinancialStatus
            customer {
              firstName
              lastName
              email
            }
            lineItems(first: 250) {
              nodes {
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
          pageInfo {
            hasNextPage
            endCursor
          }
        }
      }
    `, {
      variables: {
        first: 250,
        after: cursor,
      },
    });

    const {
      data: {
        orders: { nodes, pageInfo },
      },
    } = await response.json();

    allOrders.push(...nodes);
    hasNextPage = pageInfo.hasNextPage;
    cursor = pageInfo.endCursor;
  }

  const csvData = [];

  allOrders.forEach((order) => {
    const baseOrderData = {
      'Order ID': getOrderAdminUrl(order.id) || '',
      'Order Name': order.name || '',
      'Created At': order.createdAt || '',
      'Customer Name': order.customer ? `${order.customer.firstName} ${order.customer.lastName}` : '',
      'Customer Email': order.customer?.email || '',
      'Total Amount': order.totalPriceSet?.shopMoney?.amount || '',
      'Currency': order.totalPriceSet?.shopMoney?.currencyCode || '',
      'Fulfillment Status': order.displayFulfillmentStatus || '',
      'Financial Status': order.displayFinancialStatus || '',
    };

    if (order.lineItems && order.lineItems.nodes && order.lineItems.nodes.length > 0) {
      order.lineItems.nodes.forEach((item) => {
        csvData.push({
          ...baseOrderData,
          'Product Title': item.title || '',
          'Quantity': item.quantity || '',
          'Product Price': item.originalUnitPriceSet?.shopMoney?.amount || '',
        });
      });
    } else {
      csvData.push({
        ...baseOrderData,
        'Product Title': '',
        'Quantity': '',
        'Product Price': '',
      });
    }
  });

  const csv = Papa.unparse(csvData).trim();

  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv;charset=utf-8;',
      'Content-Disposition': `attachment; filename="all-orders-${new Date().toISOString().split('T')[0]}.csv"`,
    },
  });
};

export const headers = (headersArgs) => {
  return boundary.headers(headersArgs);
};
