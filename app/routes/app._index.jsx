import { useState } from 'react';
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import { Link, useSearchParams } from "react-router";
import Papa from 'papaparse';

const downloadCSV = (order) => {
  const data = [];

  const baseOrderData = {
    'Order ID': order.id || '',
    'Order Name': order.name || '',
    'Created At': order.createdAt || '',
    'Customer Name': order.customer ? `${order.customer.firstName} ${order.customer.lastName}` : '',
    'Customer Email': order.customer?.email || '',
    'Total Amount': order.totalPriceSet?.shopMoney?.amount || '',
    'Currency': order.totalPriceSet?.shopMoney?.currencyCode || '',
  };

  if (order.lineItems && order.lineItems.nodes && order.lineItems.nodes.length > 0) {
    order.lineItems.nodes.forEach((item) => {
      data.push({
        ...baseOrderData,
        'Product Title': item.title || '',
        'Quantity': item.quantity || '',
        'Product Price': item.originalUnitPriceSet?.shopMoney?.amount || '',
      });
    });
  } else {
    data.push({
      ...baseOrderData,
      'Product Title': '',
      'Quantity': '',
      'Product Price': '',
    });
  }

  const csv = Papa.unparse(data);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);

  link.setAttribute('href', url);
  link.setAttribute('download', `order-${order.name || order.id}.csv`);
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

export const loader = async ({ request }) => {
  const { admin } = await authenticate.admin(request);
  const url = new URL(request.url);
  const after = url.searchParams.get("after");
  const before = url.searchParams.get("before");
  const first = before ? null : 2;
  const last = before ? 2 : null;

  const response = await admin.graphql(`
    query getOrders($first: Int, $last: Int, $after: String, $before: String) {
      orders(
        first: $first
        last: $last
        after: $after
        before: $before
        sortKey: CREATED_AT
        reverse: true
      ) {
        nodes {
          id
          name
          createdAt
          updatedAt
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
          lineItems(first: 25) {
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
          hasPreviousPage
          startCursor
          endCursor
        }
      }
    }
  `, {
    variables: {
      first,
      last,
      after: after || null,
      before: before || null,
    },
  });

  const {
    data: {
      orders: { nodes, pageInfo },
    },
  } = await response.json();

  return { orders: nodes, pageInfo };
};

export default function Index({ loaderData }) {
  const { orders, pageInfo } = loaderData || { orders: [], pageInfo: {} };
  const [searchParams] = useSearchParams();
  const [isExporting, setIsExporting] = useState(false);

  const downloadAllOrdersCSV = async () => {
    setIsExporting(true);

    try {
      const response = await fetch('/app/export');
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');

      link.href = url;

      const contentDisposition = response.headers.get('Content-Disposition');
      let filename = `all-orders-${new Date().toISOString().split('T')[0]}.csv`;

      if (contentDisposition) {
        const filenameMatch = contentDisposition.match(/filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/i);

        if (filenameMatch && filenameMatch[1]) {
          filename = filenameMatch[1].replace(/['"]/g, '').trim();
        }
      }

      link.setAttribute('download', filename);
      link.style.visibility = 'hidden';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Error downloading CSV:', error);
    } finally {
      setIsExporting(false);
    }
  };

  const getNextUrl = () => {
    const params = new URLSearchParams(searchParams);

    params.set("after", pageInfo.endCursor);
    params.delete("before");

    return `?${params.toString()}`;
  };

  const getPreviousUrl = () => {
    const params = new URLSearchParams(searchParams);

    params.set("before", pageInfo.startCursor);
    params.delete("after");

    return `?${params.toString()}`;
  };

  return (
    <s-page heading="Orders">
      <div style={{ marginBottom: '20px', marginTop: '20px', display: 'flex', alignItems: 'center', gap: '10px', justifyContent: 'space-between' }}>
        <div>
          <h1 style={{ fontSize: '28px', fontWeight: 'bold' }}>
            List of orders
          </h1>
        </div>
        <div>
          <s-button onClick={downloadAllOrdersCSV} disabled={isExporting}>{isExporting ? 'Exporting...' : 'Export All Orders CSV'}</s-button>
        </div>
      </div>
      <s-table>
        <s-table-header-row>
          <s-table-header>Order</s-table-header>
          <s-table-header>Customer</s-table-header>
          <s-table-header>Amount</s-table-header>
          <s-table-header>Fulfillment status</s-table-header>
          <s-table-header>Financial status</s-table-header>
          <s-table-header>Actions</s-table-header>
        </s-table-header-row>
        <s-table-body>
          {orders.map((order) => (
            <s-table-row key={order.id}>
              <s-table-cell>{order.name}</s-table-cell>
              <s-table-cell>
                {order.customer
                  ? `${order.customer.firstName} ${order.customer.lastName} (${order.customer.email})`
                  : 'N/A'}
              </s-table-cell>
              <s-table-cell>{order.totalPriceSet.shopMoney.amount} {order.totalPriceSet.shopMoney.currencyCode}</s-table-cell>
              <s-table-cell>{order.displayFulfillmentStatus || 'N/A'}</s-table-cell>
              <s-table-cell>{order.displayFinancialStatus || 'N/A'}</s-table-cell>
              <s-table-cell>
                <s-button onClick={() => downloadCSV(order)}>
                  Download order CSV
                </s-button>
              </s-table-cell>
            </s-table-row>
          ))}
        </s-table-body>
      </s-table>
      <div style={{ marginTop: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          {pageInfo.hasPreviousPage && (
            <Link to={getPreviousUrl()}>
              <s-button variant="secondary">Previous</s-button>
            </Link>
          )}
        </div>
        <div>
          {pageInfo.hasNextPage && (
            <Link to={getNextUrl()}>
              <s-button variant="primary">Next</s-button>
            </Link>
          )}
        </div>
      </div>
    </s-page>
  );
}

export const headers = (headersArgs) => {
  return boundary.headers(headersArgs);
};
