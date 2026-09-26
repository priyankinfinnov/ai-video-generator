import { parsePagination, formatPaginatedResponse } from "./pagination";

describe("Pagination Utility (src/utils/pagination.ts)", () => {
  describe("parsePagination", () => {
    it("should use default page 1 and limit 10 when empty query provided", () => {
      const parsed = parsePagination({});
      expect(parsed).toEqual({
        page: 1,
        limit: 10,
        skip: 0,
        take: 10,
      });
    });

    it("should parse valid page and limit from query params", () => {
      const parsed = parsePagination({ page: "3", limit: "25" });
      expect(parsed).toEqual({
        page: 3,
        limit: 25,
        skip: 50,
        take: 25,
      });
    });

    it("should parse pageSize alias as limit", () => {
      const parsed = parsePagination({ page: "2", pageSize: "15" });
      expect(parsed).toEqual({
        page: 2,
        limit: 15,
        skip: 15,
        take: 15,
      });
    });

    it("should sanitize negative or NaN page to default 1", () => {
      const parsed = parsePagination({ page: "-5", limit: "invalid" });
      expect(parsed.page).toBe(1);
      expect(parsed.limit).toBe(10);
      expect(parsed.skip).toBe(0);
    });

    it("should clamp limit to maxLimit", () => {
      const parsed = parsePagination({ page: 1, limit: 500 }, 10, 100);
      expect(parsed.limit).toBe(100);
      expect(parsed.take).toBe(100);
    });
  });

  describe("formatPaginatedResponse", () => {
    it("should correctly compute totalPages, hasNextPage, and hasPrevPage on first page", () => {
      const items = [{ id: 1 }, { id: 2 }];
      const response = formatPaginatedResponse(items, 25, { page: 1, limit: 10 });

      expect(response.data).toEqual(items);
      expect(response.pagination).toEqual({
        page: 1,
        limit: 10,
        totalCount: 25,
        totalPages: 3,
        hasNextPage: true,
        hasPrevPage: false,
      });
    });

    it("should correctly indicate hasPrevPage and hasNextPage for middle pages", () => {
      const items = [{ id: 11 }];
      const response = formatPaginatedResponse(items, 30, { page: 2, limit: 10 });

      expect(response.pagination.page).toBe(2);
      expect(response.pagination.totalPages).toBe(3);
      expect(response.pagination.hasNextPage).toBe(true);
      expect(response.pagination.hasPrevPage).toBe(true);
    });

    it("should correctly indicate last page", () => {
      const items = [{ id: 21 }];
      const response = formatPaginatedResponse(items, 25, { page: 3, limit: 10 });

      expect(response.pagination.hasNextPage).toBe(false);
      expect(response.pagination.hasPrevPage).toBe(true);
    });

    it("should handle 0 total items cleanly", () => {
      const response = formatPaginatedResponse([], 0, { page: 1, limit: 10 });

      expect(response.data).toEqual([]);
      expect(response.pagination.totalCount).toBe(0);
      expect(response.pagination.totalPages).toBe(0);
      expect(response.pagination.hasNextPage).toBe(false);
      expect(response.pagination.hasPrevPage).toBe(false);
    });
  });
});
