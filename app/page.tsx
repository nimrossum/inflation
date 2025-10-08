"use client";

import { useState, useEffect, useTransition } from "react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  parseReceipt,
  groupReceiptsByProduct,
  calculateInflation,
  type ParsedReceipt,
} from "@/lib/receipt-parser";
import { format } from "date-fns";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ScatterChart,
  Scatter,
} from "recharts";

export default function Home() {
  const [_, startTransition] = useTransition();
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [receipts, setReceipts] = useState<ParsedReceipt[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<string | null>(null);
  const [sortConfig, setSortConfig] = useState<{
    key: "name" | "purchaseCount" | "firstPrice" | "lastPrice" | "inflation";
    direction: "asc" | "desc";
  }>({ key: "inflation", direction: "desc" });
  const [selectedStores, setSelectedStores] = useState<Set<string>>(new Set());
  const [selectedReceipt, setSelectedReceipt] = useState<ParsedReceipt | null>(null);
  const [activeTab, setActiveTab] = useState<string>("products");

  useEffect(() => {
    // Check if user has tokens in cookie via API
    const checkAuth = async () => {
      try {
        const response = await fetch("/api/auth/status");
        const data = await response.json();
        setIsAuthenticated(data.authenticated);
      } catch (error) {
        console.error("Error checking auth status:", error);
        setIsAuthenticated(false);
      }
    };
    checkAuth();
  }, []);

  const handleLogin = async () => {
    try {
      const response = await fetch("/api/auth");
      const data = await response.json();
      window.location.href = data.url;
    } catch (error) {
      console.error("Error initiating login:", error);
    }
  };

  const fetchReceipts = async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/receipts");
      const data = await response.json();

      if (data.receipts) {
        // Log first receipt for debugging
        if (data.receipts.length > 0) {
          console.log("Sample receipt:", data.receipts[0]);
        }

        const parsedReceipts = data.receipts
          .map((r: any) =>
            parseReceipt(r.id, r.subject, r.from, r.date, r.body)
          )
          .filter((r: ParsedReceipt | null) => r !== null) as ParsedReceipt[];

        setReceipts(parsedReceipts);
      }
    } catch (error) {
      console.error("Error fetching receipts:", error);
    } finally {
      setLoading(false);
    }
  };

  // Get unique stores for filter
  const uniqueStores = Array.from(new Set(receipts.map((r) => r.store))).sort();

  // Filter receipts by selected stores
  const filteredReceipts =
    selectedStores.size > 0
      ? receipts.filter((r) => selectedStores.has(r.store))
      : receipts;

  const toggleStore = (store: string) => {
    setSelectedStores((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(store)) {
        newSet.delete(store);
      } else {
        newSet.add(store);
      }
      return newSet;
    });
  };

  const selectAllStores = () => {
    setSelectedStores(new Set(uniqueStores));
  };

  const clearAllStores = () => {
    setSelectedStores(new Set());
  };

  const productHistory = groupReceiptsByProduct(filteredReceipts);
  const products = Array.from(productHistory.entries()).map(
    ([name, history]) => ({
      name,
      purchaseCount: history.purchases.length,
      inflation: calculateInflation(history.purchases),
      firstPrice: history.purchases[0]?.price || 0,
      lastPrice: history.purchases[history.purchases.length - 1]?.price || 0,
    })
  );

  const handleSort = (key: typeof sortConfig.key) => {
    setSortConfig((prev) => ({
      key,
      direction: prev.key === key && prev.direction === "asc" ? "desc" : "asc",
    }));
  };

  const sortedProducts = [...products].sort((a, b) => {
    const aValue = a[sortConfig.key];
    const bValue = b[sortConfig.key];

    if (typeof aValue === "string" && typeof bValue === "string") {
      return sortConfig.direction === "asc"
        ? aValue.localeCompare(bValue)
        : bValue.localeCompare(aValue);
    }

    return sortConfig.direction === "asc"
      ? (aValue as number) - (bValue as number)
      : (bValue as number) - (aValue as number);
  });

  const selectedProductData = selectedProduct
    ? productHistory.get(selectedProduct)
    : null;

  // Convert purchases to scatter plot data with timestamp for x-axis
  const chartData = selectedProductData
    ? selectedProductData.purchases.map((p) => ({
        timestamp: p.date.getTime(), // Use timestamp for true time-based x-axis
        price: p.price,
        quantity: p.quantity,
        date: format(p.date, "yyyy-MM-dd"),
        store: p.store,
      }))
    : [];

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>Inflation Tracker</CardTitle>
            <CardDescription>
              Track price changes over time by analyzing your receipts from
              Gmail
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={handleLogin} className="w-full">
              Connect Gmail Account
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen p-4 md:p-8">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex justify-between items-center">
          <div>
            <h1 className="text-3xl font-bold">Inflation Tracker</h1>
            <p className="text-muted-foreground">
              {selectedStores.size > 0
                ? `Analyzing ${filteredReceipts.length} receipts from ${selectedStores.size} store(s)`
                : `Analyzing ${receipts.length} receipts from all stores`}
            </p>
          </div>
          <Button onClick={fetchReceipts} disabled={loading}>
            {loading ? "Loading..." : "Fetch Receipts"}
          </Button>
        </div>

        {receipts.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Filter by Store</CardTitle>
              <CardDescription>
                Select multiple stores to compare prices across them
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={selectAllStores}>
                  Select All
                </Button>
                <Button size="sm" variant="outline" onClick={clearAllStores}>
                  Clear All
                </Button>
              </div>
              <div className="flex gap-2 flex-wrap">
                {uniqueStores.map((store) => (
                  <Button
                    key={store}
                    variant={selectedStores.has(store) ? "default" : "outline"}
                    onClick={() => startTransition(() => toggleStore(store))}
                  >
                    {store}
                  </Button>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {receipts.length === 0 && !loading && (
          <Card>
            <CardContent className="pt-6">
              <p className="text-center text-muted-foreground">
                Click &quot;Fetch Receipts&quot; to analyze your email receipts
              </p>
            </CardContent>
          </Card>
        )}

        {receipts.length > 0 && (
          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="products">Product Price History</TabsTrigger>
              <TabsTrigger value="purchases" disabled={!selectedProduct}>
                Purchase History {selectedProduct && `(${selectedProduct})`}
              </TabsTrigger>
              <TabsTrigger value="receipts">Receipts</TabsTrigger>
            </TabsList>

            <TabsContent value="products">
              <Card>
                <CardHeader>
                  <CardTitle>Product Price History</CardTitle>
                  <CardDescription>
                    Products with multiple purchases showing inflation trends
                  </CardDescription>
                </CardHeader>
                <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead
                        className="cursor-pointer hover:bg-muted"
                        onClick={() => handleSort("name")}
                      >
                        Product{" "}
                        {sortConfig.key === "name" &&
                          (sortConfig.direction === "asc" ? "↑" : "↓")}
                      </TableHead>
                      <TableHead
                        className="cursor-pointer hover:bg-muted"
                        onClick={() => handleSort("purchaseCount")}
                      >
                        Purchases{" "}
                        {sortConfig.key === "purchaseCount" &&
                          (sortConfig.direction === "asc" ? "↑" : "↓")}
                      </TableHead>
                      <TableHead
                        className="cursor-pointer hover:bg-muted"
                        onClick={() => handleSort("firstPrice")}
                      >
                        First Price{" "}
                        {sortConfig.key === "firstPrice" &&
                          (sortConfig.direction === "asc" ? "↑" : "↓")}
                      </TableHead>
                      <TableHead
                        className="cursor-pointer hover:bg-muted"
                        onClick={() => handleSort("lastPrice")}
                      >
                        Latest Price{" "}
                        {sortConfig.key === "lastPrice" &&
                          (sortConfig.direction === "asc" ? "↑" : "↓")}
                      </TableHead>
                      <TableHead
                        className="cursor-pointer hover:bg-muted"
                        onClick={() => handleSort("inflation")}
                      >
                        Inflation{" "}
                        {sortConfig.key === "inflation" &&
                          (sortConfig.direction === "asc" ? "↑" : "↓")}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {sortedProducts
                      .filter((p) => p.purchaseCount >= 2)
                      .map((product) => (
                        <TableRow
                          key={product.name}
                          className="cursor-pointer hover:bg-muted"
                          onClick={() => {
                            setSelectedProduct(product.name);
                            setActiveTab("purchases");
                          }}
                        >
                          <TableCell className="font-medium">
                            {product.name}
                          </TableCell>
                          <TableCell>{product.purchaseCount}</TableCell>
                          <TableCell>
                            {product.firstPrice.toFixed(2)} NOK
                          </TableCell>
                          <TableCell>
                            {product.lastPrice.toFixed(2)} NOK
                          </TableCell>
                          <TableCell>
                            <span
                              className={
                                product.inflation > 0
                                  ? "text-red-600"
                                  : "text-green-600"
                              }
                            >
                              {product.inflation > 0 ? "+" : ""}
                              {product.inflation.toFixed(1)}%
                            </span>
                          </TableCell>
                        </TableRow>
                      ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
            </TabsContent>

            <TabsContent value="purchases">
              {selectedProduct && chartData.length > 0 ? (
                <>
                <Card>
                  <CardHeader>
                    <CardTitle>Price Trend: {selectedProduct}</CardTitle>
                    <CardDescription>
                      Each point represents an actual purchase (size = quantity)
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <ResponsiveContainer width="100%" height={400}>
                      <ScatterChart>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis
                        dataKey="timestamp"
                        type="number"
                        domain={["dataMin", "dataMax"]}
                        tickFormatter={(timestamp) =>
                          format(new Date(timestamp), "MMM yyyy")
                        }
                        label={{
                          value: "Date",
                          position: "insideBottom",
                          offset: -5,
                        }}
                      />
                      <YAxis
                        dataKey="price"
                        type="number"
                        label={{
                          value: "Price (DKK)",
                          angle: -90,
                          position: "insideLeft",
                        }}
                      />
                      <Tooltip
                        cursor={{ strokeDasharray: "3 3" }}
                        content={({ active, payload }) => {
                          if (active && payload && payload.length) {
                            const data = payload[0].payload;
                            return (
                              <div className="bg-background border rounded p-2 shadow-lg">
                                <p className="font-semibold">{data.date}</p>
                                <p className="text-blue-600">
                                  Price: {data.price.toFixed(2)} DKK
                                </p>
                                <p className="text-green-600">
                                  Quantity: {data.quantity}
                                </p>
                                <p className="text-sm text-muted-foreground">
                                  {data.store}
                                </p>
                              </div>
                            );
                          }
                          return null;
                        }}
                        wrapperStyle={{ zIndex: 100 }}
                        allowEscapeViewBox={{ x: true, y: true }}
                      />
                      <Scatter
                        data={chartData}
                        fill="#8884d8"
                        line={{ stroke: "#8884d8", strokeWidth: 1 }}
                        lineType="joint"
                        shape="circle"
                        isAnimationActive={false}
                      />
                    </ScatterChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Purchase History: {selectedProduct}</CardTitle>
                  <CardDescription>
                    All purchases of this product - click to view full receipt
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Date</TableHead>
                        <TableHead>Store</TableHead>
                        <TableHead>Price</TableHead>
                        <TableHead>Quantity</TableHead>
                        <TableHead>Total</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {selectedProductData?.purchases.map((purchase, idx) => {
                        const receipt = receipts.find(
                          (r) =>
                            r.date.getTime() === purchase.date.getTime() &&
                            r.store === purchase.store
                        );
                        return (
                          <TableRow
                            key={idx}
                            className="cursor-pointer hover:bg-muted"
                            onClick={() => receipt && setSelectedReceipt(receipt)}
                          >
                            <TableCell>
                              {format(purchase.date, "yyyy-MM-dd")}
                            </TableCell>
                            <TableCell>{purchase.store}</TableCell>
                            <TableCell>{purchase.price.toFixed(2)} DKK</TableCell>
                            <TableCell>{purchase.quantity}</TableCell>
                            <TableCell>
                              {(purchase.price * purchase.quantity).toFixed(2)} DKK
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>

              {selectedReceipt && (
                <Card className="border-2 border-primary mt-4">
                  <CardHeader>
                    <div className="flex justify-between items-center">
                      <div>
                        <CardTitle>Receipt Details</CardTitle>
                        <CardDescription>
                          {selectedReceipt.store} - {format(selectedReceipt.date, "yyyy-MM-dd")}
                        </CardDescription>
                      </div>
                      <Button variant="outline" onClick={() => setSelectedReceipt(null)}>
                        Close
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-4">
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <p className="text-sm text-muted-foreground">Date</p>
                          <p className="font-medium">{format(selectedReceipt.date, "PPP")}</p>
                        </div>
                        <div>
                          <p className="text-sm text-muted-foreground">Store</p>
                          <p className="font-medium">{selectedReceipt.store}</p>
                        </div>
                        <div>
                          <p className="text-sm text-muted-foreground">Total Amount</p>
                          <p className="font-medium text-lg">
                            {selectedReceipt.totalAmount.toFixed(2)} {selectedReceipt.currency}
                          </p>
                        </div>
                        <div>
                          <p className="text-sm text-muted-foreground">Items</p>
                          <p className="font-medium">{selectedReceipt.items.length}</p>
                        </div>
                      </div>

                      {selectedReceipt.items.length > 0 && (
                        <div>
                          <h4 className="font-semibold mb-2">Items</h4>
                          <Table>
                            <TableHeader>
                              <TableRow>
                                <TableHead>Item</TableHead>
                                <TableHead>Quantity</TableHead>
                                <TableHead>Unit Price</TableHead>
                                <TableHead>Total</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {selectedReceipt.items.map((item, idx) => (
                                <TableRow key={idx}>
                                  <TableCell className="font-medium">{item.name}</TableCell>
                                  <TableCell>{item.quantity}</TableCell>
                                  <TableCell>
                                    {item.price.toFixed(2)} {selectedReceipt.currency}
                                  </TableCell>
                                  <TableCell>
                                    {item.totalPrice.toFixed(2)} {selectedReceipt.currency}
                                  </TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>
              )}
              </>
              ) : (
                <Card>
                  <CardContent className="pt-6">
                    <p className="text-center text-muted-foreground">
                      Select a product from the Product Price History tab to view its purchase history
                    </p>
                  </CardContent>
                </Card>
              )}
            </TabsContent>

            <TabsContent value="receipts">
            <Card>
              <CardHeader>
                <CardTitle>All Receipts</CardTitle>
                <CardDescription>
                  Complete list of parsed receipts
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Store</TableHead>
                      <TableHead>Total</TableHead>
                      <TableHead>Items</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredReceipts
                      .sort((a, b) => b.date.getTime() - a.date.getTime())
                      .map((receipt) => (
                        <TableRow
                          key={receipt.id}
                          className="cursor-pointer hover:bg-muted"
                          onClick={() => setSelectedReceipt(receipt)}
                        >
                          <TableCell>
                            {format(receipt.date, "yyyy-MM-dd")}
                          </TableCell>
                          <TableCell>{receipt.store}</TableCell>
                          <TableCell>
                            {receipt.totalAmount.toFixed(2)} {receipt.currency}
                          </TableCell>
                          <TableCell>{receipt.items.length} items</TableCell>
                        </TableRow>
                      ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>

            {selectedReceipt && (
              <Card className="border-2 border-primary mt-4">
                <CardHeader>
                  <div className="flex justify-between items-center">
                    <div>
                      <CardTitle>Receipt Details</CardTitle>
                      <CardDescription>
                        {selectedReceipt.store} - {format(selectedReceipt.date, "yyyy-MM-dd")}
                      </CardDescription>
                    </div>
                    <Button variant="outline" onClick={() => setSelectedReceipt(null)}>
                      Close
                    </Button>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <p className="text-sm text-muted-foreground">Date</p>
                        <p className="font-medium">{format(selectedReceipt.date, "PPP")}</p>
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground">Store</p>
                        <p className="font-medium">{selectedReceipt.store}</p>
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground">Total Amount</p>
                        <p className="font-medium text-lg">
                          {selectedReceipt.totalAmount.toFixed(2)} {selectedReceipt.currency}
                        </p>
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground">Items</p>
                        <p className="font-medium">{selectedReceipt.items.length}</p>
                      </div>
                    </div>

                    {selectedReceipt.items.length > 0 && (
                      <div>
                        <h4 className="font-semibold mb-2">Items</h4>
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Item</TableHead>
                              <TableHead>Quantity</TableHead>
                              <TableHead>Unit Price</TableHead>
                              <TableHead>Total</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {selectedReceipt.items.map((item, idx) => (
                              <TableRow key={idx}>
                                <TableCell className="font-medium">{item.name}</TableCell>
                                <TableCell>{item.quantity}</TableCell>
                                <TableCell>
                                  {item.price.toFixed(2)} {selectedReceipt.currency}
                                </TableCell>
                                <TableCell>
                                  {item.totalPrice.toFixed(2)} {selectedReceipt.currency}
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            )}
            </TabsContent>
          </Tabs>
        )}
      </div>
    </div>
  );
}

