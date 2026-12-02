import React, { useEffect, useState } from "react";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import GoodsReceiveTable from "@/components/goodsReceiveTable";
import apiService from "@/services/apiService";
import {
  buildCountObject,
  buildCountQuery,
  buildFilterObject,
  buildFilterQuery,
} from "@/utils/utils";
import {
  mergeRememberedPagination,
  readListMemory,
  useSaveListMemory,
} from "@/utils/listMemory";
import Pagination from "@/components/pagination";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Search, Loader2 } from "lucide-react";
import useDebounce from "@/hooks/useDebounce";
import { useSearchParams, useNavigate } from "react-router-dom";
import { useGrn } from "@/context/grnContext";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";

function PurchaseOrder() {
  const navigate = useNavigate();
  const userDetails = JSON.parse(localStorage.getItem("userDetails"));
  const { goodsData, isLoading, setLoading, setGoodsData, setError } = useGrn();

  const remembered = readListMemory("po");
  const [searchValue, setSearchValue] = useState(remembered.searchValue || "");
  const [totalCount, setTotalCount] = useState(0);
  const [pagination, setPagination] = useState(() =>
    mergeRememberedPagination(
      {
        where: {
          poStatus: null,
          itemsiteCode: userDetails?.siteCode,
          suppCode: null,
        },
        like: null,
        skip: 0,
        limit: 10,
        order: "poNo DESC",
      },
      remembered.pagination,
    ),
  );
  const [supplierOptions, setSupplierOptions] = useState([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [activeTab, setActiveTab] = useState(remembered.activeTab || "all");
  useSaveListMemory("po", { searchValue, activeTab, pagination });

  const debouncedSearchValue = useDebounce(searchValue, 1000);

  const getPOTable = async () => {
    setLoading(true);

    try {
      const filter = buildFilterObject(pagination);
      const countFilter = buildCountObject(pagination);
      const query = `?filter=${encodeURIComponent(JSON.stringify(filter))}`;
      const countQuery = `?where=${encodeURIComponent(
        JSON.stringify(countFilter.where)
      )}`;

      const [dataResponse, countResponse] = await Promise.all([
        apiService.get(`pos${query}`),
        apiService.get(`pos/count${countQuery}`),
      ]);

      setGoodsData(dataResponse);
      setTotalCount(countResponse.count);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const getSupplierList = async () => {
    try {
      const res = await apiService.get("ItemSupplies");
      const options = res
        .filter((item) => item.splyCode)
        .map((item) => ({
          label: item.supplydesc,
          value: item.splyCode,
        }));
      setSupplierOptions(options);
    } catch (err) {
      console.error("Error fetching suppliers:", err);
    }
  };  

  useEffect(() => {
    const initialize = async () => {
      try {
        await getSupplierList();
        await getPOTable();
      } catch (error) {
        console.error("Error initializing:", error);
      } finally {
        setInitialLoading(false);
      }
    };

    initialize();
  }, []); // Run only once on mount

  useEffect(() => {
    if (!initialLoading) {
      getPOTable();
    }
  }, [
    pagination.skip,
    pagination.where.poStatus,
    pagination.where.suppCode,
    debouncedSearchValue,
    pagination.order
  ]);

  const handleSearch = (e) => {
    const value = e.target.value;
    setSearchValue(value);

    if (value) {
      setPagination((prev) => ({
        ...prev,
        like: {
          poNo: value,
          poDate: value,
          poRef: value,
          suppCode: value,
          poTtamt: value,
          poStatus: value,
        },
        skip: 0,
      }));
    } else {
      setPagination((prev) => ({
        ...prev,
        like: null,
        skip: 0,
      }));
    }
  };

  const handleTabChange = (value) => {
    const status = value === "open" ? "Open" : value === "posted" ? "Posted" : value === "approved" ? "Approved" : null;
    setActiveTab(value);
    setPagination((prev) => ({
      ...prev,
      where: {
        ...prev.where,
        poStatus: status,
      },
      skip: 0,
    }));
  };

  const handlePageChange = (newPage) => {
    setPagination((prev) => ({
      ...prev,
      skip: (newPage - 1) * prev.limit,
    }));
  };

  const handleRoute = () => {
    console.log("Create New clicked");
    navigate("/purchase-order/add/"); // Navigate to the add page
  };

  const handleSort = (key, direction) => {
    setPagination((prev) => ({
      ...prev,
      order: `${key} ${direction === 'ascending' ? 'ASC' : 'DESC'}, poNo DESC`,
      skip: 0, // Reset to first page when sorting
    }));
  };

  return (
    <>
      {initialLoading ? (
        <div className="flex flex-col items-center justify-center h-screen">
          <Loader2 className="w-8 h-8 text-gray-500 animate-spin" />
          <span className="text-gray-600 ml-4 text-sm">Loading...</span>
        </div>
      ) : (
        <div className="h-screen w-full mt-6 light">
          <div className="ml-2 mb-7 flex items-center gap-4">
            <h1 className="text-2xl font-bold text-gray-900">
              Purchase Order
            </h1>
            <Button
              onClick={handleRoute}
              className="shrink-0 bg-blue-950 text-white hover:bg-blue-700 cursor-pointer"
            >
              + Create New
            </Button>
          </div>

          <Tabs
            value={activeTab}
            className="w-full"
            onValueChange={(value) => {
              handleTabChange(value);
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-6">
              <div className="flex flex-wrap gap-4 items-center min-w-0">
                <div className="w-[280px] relative">
                  <Input
                    placeholder="Search by PO no, Ref no, Total amount"
                    value={searchValue}
                    onChange={(e) => handleSearch(e)}
                    className="pl-10"
                  />
                  <Search className="w-5 h-5 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500" />
                </div>

                <Select
                  onValueChange={(value) => {
                    setPagination((prev) => ({
                      ...prev,
                      where: {
                        ...prev.where,
                        suppCode: value === "all" ? null : value,
                      },
                      skip: 0,
                    }));
                  }}
                >
                  <SelectTrigger className="w-[200px]">
                    <SelectValue placeholder="Filter by supplier" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Suppliers</SelectItem>
                    {supplierOptions.map((supplier) => (
                      <SelectItem key={supplier.value} value={supplier.value}>
                        {supplier.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <TabsList className="shrink-0 bg-gray-200 h-[38px] w-[380px]">
                <TabsTrigger className="cursor-pointer px-4" value="all">
                  All
                </TabsTrigger>
                <TabsTrigger className="cursor-pointer px-4" value="open">
                  Open
                </TabsTrigger>
                <TabsTrigger className="cursor-pointer px-4" value="posted">
                  Posted
                </TabsTrigger>
                <TabsTrigger className="cursor-pointer px-4" value="approved">
                  Approved
                </TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value="all">
              <GoodsReceiveTable 
                data={goodsData} 
                isLoading={isLoading} 
                onSort={handleSort}
                type="po"
                supplierOptions={supplierOptions}
              />
            </TabsContent>
            <TabsContent value="open">
              <GoodsReceiveTable 
                data={goodsData} 
                isLoading={isLoading} 
                onSort={handleSort}
                type="po"
                supplierOptions={supplierOptions}
              />
            </TabsContent>
            <TabsContent value="posted">
              <GoodsReceiveTable 
                data={goodsData} 
                isLoading={isLoading} 
                onSort={handleSort}
                type="po"
                supplierOptions={supplierOptions}
              />
            </TabsContent>
            <TabsContent value="approved">
              <GoodsReceiveTable 
                data={goodsData} 
                isLoading={isLoading} 
                onSort={handleSort}
                type="po"
                supplierOptions={supplierOptions}
              />
            </TabsContent>
          </Tabs>

          <Pagination
            currentPage={Math.ceil(pagination.skip / pagination.limit) + 1}
            totalPages={Math.ceil(totalCount / pagination.limit)}
            onPageChange={handlePageChange}
          />
        </div>
      )}
    </>
  );
}

export default PurchaseOrder;

