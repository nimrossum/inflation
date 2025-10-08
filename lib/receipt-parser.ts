export interface ParsedReceipt {
  id: string;
  date: Date;
  store: string;
  totalAmount: number;
  currency: string;
  items: ReceiptItem[];
  rawText: string;
}

export interface ReceiptItem {
  name: string;
  quantity: number;
  price: number;
  totalPrice: number;
}

export function parseReceipt(
  id: string,
  subject: string,
  from: string,
  dateStr: string,
  body: string
): ParsedReceipt | null {
  try {
    const date = new Date(dateStr);

    // Extract store name from sender or subject
    const store = extractStoreName(from, subject);

    // Extract total amount
    const totalAmount = extractTotalAmount(body);

    // Extract currency - try to detect from email domain or content
    let currency = extractCurrency(body);
    if (!currency) {
      // Default based on email sender domain
      if (from.includes('@netto.dk') || from.includes('.dk')) {
        currency = 'DKK';
      } else if (from.includes('.no')) {
        currency = 'NOK';
      } else if (from.includes('.se')) {
        currency = 'SEK';
      } else {
        currency = 'DKK'; // Default to DKK
      }
    }

    // Extract items
    const items = extractItems(body);

    return {
      id,
      date,
      store,
      totalAmount,
      currency,
      items,
      rawText: body,
    };
  } catch (error) {
    console.error('Error parsing receipt:', error);
    return null;
  }
}

function extractStoreName(from: string, subject: string): string {
  // Try to extract from subject line (e.g., "Kvittering fra Netto Borgmester Fischers Vej")
  const subjectMatch = subject.match(/(?:fra|from)\s+(.+)/i);
  if (subjectMatch) {
    return subjectMatch[1].trim();
  }

  // Try to extract from email sender
  const emailMatch = from.match(/([^<@]+)(?:@|<)/);
  if (emailMatch) {
    return emailMatch[1].trim();
  }

  return 'Unknown Store';
}

function extractTotalAmount(body: string): number {
  // Common patterns for total amount in Danish/Norwegian receipts
  const patterns = [
    /I ALT[:\s<>\/h2]+(\d+[.,]\d{2})/i, // Danish "I ALT"
    /totalt?[:\s]+(?:kr\.?\s*)?(\d+[.,]\d{2})/i,
    /sum[:\s]+(?:kr\.?\s*)?(\d+[.,]\d{2})/i,
    /total[:\s]+(?:kr\.?\s*)?(\d+[.,]\d{2})/i,
    /beløp[:\s]+(?:kr\.?\s*)?(\d+[.,]\d{2})/i,
    /(?:kr\.?\s*)?(\d+[.,]\d{2})\s*(?:total|sum)/i,
  ];

  for (const pattern of patterns) {
    const match = body.match(pattern);
    if (match) {
      return parseFloat(match[1].replace(',', '.'));
    }
  }

  return 0;
}

function extractCurrency(body: string): string | null {
  const currencyPatterns = [
    /\b(NOK|SEK|DKK|EUR|USD)\b/i,
    /\bkr\b/i, // Norwegian kroner
  ];

  for (const pattern of currencyPatterns) {
    const match = body.match(pattern);
    if (match && match[1]) {
      const currency = match[1].toUpperCase();
      return currency === 'KR' ? 'DKK' : currency;
    }
  }

  return null;
}

function extractItems(body: string): ReceiptItem[] {
  const items: ReceiptItem[] = [];

  // Pattern for HTML receipt items from Netto
  // Example: <p>MATILDE KAKAOMÆLK 1L</p> ... <p>1 stk</p> ... <h4>10,00</h4>
  const htmlItemPattern = /<p>([^<]+)<\/p>\s*<\/td>\s*<td[^>]*>\s*<p>(\d+)\s*stk<\/p>\s*<\/td>\s*<td[^>]*>\s*<h4>(\d+[.,]\d{2})<\/h4>/gi;

  let match;
  while ((match = htmlItemPattern.exec(body)) !== null) {
    const name = match[1].trim();
    const quantity = parseInt(match[2]);
    const totalPrice = parseFloat(match[3].replace(',', '.'));
    const price = totalPrice / quantity;

    items.push({
      name,
      quantity,
      price,
      totalPrice,
    });
  }

  // Fallback: Pattern for plain text items
  // Example: "Melk 1x 25.90" or "Brød 2 x 15.00"
  if (items.length === 0) {
    const textItemPattern = /([A-Za-zæøåÆØÅ\s]+)\s+(\d+)\s*x?\s*(?:kr\.?\s*)?(\d+[.,]\d{2})/gi;
    while ((match = textItemPattern.exec(body)) !== null) {
      const name = match[1].trim();
      const quantity = parseInt(match[2]);
      const price = parseFloat(match[3].replace(',', '.'));

      items.push({
        name,
        quantity,
        price,
        totalPrice: quantity * price,
      });
    }
  }

  return items;
}

export function groupReceiptsByProduct(receipts: ParsedReceipt[]): Map<string, ProductHistory> {
  const productMap = new Map<string, ProductHistory>();

  for (const receipt of receipts) {
    for (const item of receipt.items) {
      const normalizedName = normalizeProductName(item.name);

      if (!productMap.has(normalizedName)) {
        productMap.set(normalizedName, {
          name: normalizedName,
          purchases: [],
        });
      }

      productMap.get(normalizedName)!.purchases.push({
        date: receipt.date,
        price: item.price,
        quantity: item.quantity,
        store: receipt.store,
      });
    }
  }

  // Sort purchases by date for each product
  for (const product of productMap.values()) {
    product.purchases.sort((a, b) => a.date.getTime() - b.date.getTime());
  }

  return productMap;
}

export interface ProductHistory {
  name: string;
  purchases: ProductPurchase[];
}

export interface ProductPurchase {
  date: Date;
  price: number;
  quantity: number;
  store: string;
}

function normalizeProductName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

export function calculateInflation(purchases: ProductPurchase[]): number {
  if (purchases.length < 2) return 0;

  const firstPrice = purchases[0].price;
  const lastPrice = purchases[purchases.length - 1].price;

  return ((lastPrice - firstPrice) / firstPrice) * 100;
}
