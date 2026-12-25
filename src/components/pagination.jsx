import React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

function Pagination({ currentPage, totalPages, onPageChange }) {
  const isFirstPage = currentPage === 1;
  const isLastPage = currentPage === totalPages || totalPages === 0;

  const getPageNumbers = () => {
    const pages = [];
    const maxPageButtons = 3;
    let startPage = Math.max(2, currentPage - Math.floor(maxPageButtons / 2));
    let endPage = startPage + maxPageButtons - 1;

    if (endPage >= totalPages - 1) {
      endPage = totalPages - 1;
      startPage = Math.max(2, endPage - maxPageButtons + 1);
    }

    for (let i = startPage; i <= endPage; i++) {
      pages.push(i);
    }

    return pages;
  };

  const handlePageChange = (page) => {
    if (page !== currentPage && page >= 1 && page <= totalPages) {
      onPageChange(page);
    }
  };

  if (!totalPages) return null;

  return (
    <div className="flex items-center justify-end gap-1 px-1 pt-4">
      <Button
        type="button"
        variant="outline"
        size="icon"
        onClick={() => handlePageChange(currentPage - 1)}
        disabled={isFirstPage}
        className="h-8 w-8"
      >
        <ChevronLeft className="w-4 h-4" />
      </Button>
      <Button
        type="button"
        variant={currentPage === 1 ? "default" : "outline"}
        size="sm"
        onClick={() => handlePageChange(1)}
        className="h-8 min-w-8 px-2"
      >
        1
      </Button>

      {currentPage > 3 && (
        <span className="px-2 text-sm text-muted-foreground">...</span>
      )}

      {getPageNumbers().map((page) => (
        <Button
          type="button"
          key={page}
          variant={page === currentPage ? "default" : "outline"}
          size="sm"
          onClick={() => handlePageChange(page)}
          className="h-8 min-w-8 px-2"
        >
          {page}
        </Button>
      ))}

      {currentPage < totalPages - 2 && (
        <span className="px-2 text-sm text-muted-foreground">...</span>
      )}

      {totalPages > 1 && (
        <Button
          type="button"
          variant={currentPage === totalPages ? "default" : "outline"}
          size="sm"
          onClick={() => handlePageChange(totalPages)}
          className="h-8 min-w-8 px-2"
        >
          {totalPages}
        </Button>
      )}
      <Button
        type="button"
        variant="outline"
        size="icon"
        onClick={() => handlePageChange(currentPage + 1)}
        disabled={isLastPage}
        className="h-8 w-8"
      >
        <ChevronRight className="w-4 h-4" />
      </Button>
    </div>
  );
}

export default Pagination;
