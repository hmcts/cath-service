import { requireRole, USER_ROLES } from "@hmcts/auth";
import { searchUsers, validateSearchFilters } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

interface UserManagementSession {
  userManagement?: {
    filters?: {
      email?: string;
      userId?: string;
      userProvenanceId?: string;
      roles?: string[];
      provenances?: string[];
    };
    page?: number;
  };
}

const getHandler = async (req: Request, res: Response) => {
  const session = req.session as UserManagementSession;
  const filters = session.userManagement?.filters || {};
  const page = Number(req.query.page) || session.userManagement?.page || 1;

  let searchResult: Awaited<ReturnType<typeof searchUsers>>;
  let noResultsError: { text: string; href: string } | null = null;

  try {
    searchResult = await searchUsers(filters, page);

    const hasActiveFilters = Object.values(filters).some((value) => (Array.isArray(value) ? value.length > 0 : Boolean(value)));
    if (searchResult.totalCount === 0 && hasActiveFilters) {
      noResultsError = {
        text: en.noResultsError,
        href: "#email"
      };
    }
  } catch (error) {
    console.error("Error searching users:", {
      error,
      filters,
      page,
      timestamp: new Date().toISOString()
    });
    searchResult = {
      users: [],
      totalCount: 0,
      currentPage: 1,
      totalPages: 0
    };
  }

  // Build selected filter groups
  const selectedFilterGroups = [];

  if (filters.email) {
    selectedFilterGroups.push({
      heading: en.emailLabel,
      tags: [
        {
          label: filters.email,
          removeUrl: "/user-management/remove-filter?filter=email"
        }
      ]
    });
  }

  if (filters.userId) {
    selectedFilterGroups.push({
      heading: en.userIdLabel,
      tags: [
        {
          label: filters.userId,
          removeUrl: "/user-management/remove-filter?filter=userId"
        }
      ]
    });
  }

  if (filters.userProvenanceId) {
    selectedFilterGroups.push({
      heading: en.userProvenanceIdLabel,
      tags: [
        {
          label: filters.userProvenanceId,
          removeUrl: "/user-management/remove-filter?filter=userProvenanceId"
        }
      ]
    });
  }

  if (filters.roles && filters.roles.length > 0) {
    const roleLabels: Record<string, string> = {
      VERIFIED: en.roleVerified,
      INTERNAL_ADMIN_CTSC: en.roleCtscAdmin,
      INTERNAL_ADMIN_LOCAL: en.roleLocalAdmin,
      SYSTEM_ADMIN: en.roleSystemAdmin
    };

    selectedFilterGroups.push({
      heading: en.rolesLabel,
      tags: filters.roles.map((role) => ({
        label: roleLabels[role] || role,
        removeUrl: `/user-management/remove-filter?filter=role&value=${role}`
      }))
    });
  }

  if (filters.provenances && filters.provenances.length > 0) {
    const provenanceLabels: Record<string, string> = {
      CFT_IDAM: en.provenanceCftIdam,
      SSO: en.provenanceSso,
      PI_AAD: en.provenanceB2c,
      CRIME_IDAM: en.provenanceCrimeIdam
    };

    selectedFilterGroups.push({
      heading: en.provenancesLabel,
      tags: filters.provenances.map((provenance) => ({
        label: provenanceLabels[provenance] || provenance,
        removeUrl: `/user-management/remove-filter?filter=provenance&value=${provenance}`
      }))
    });
  }

  // Create label mappings for table display
  const roleLabels: Record<string, string> = {
    VERIFIED: en.roleVerified,
    INTERNAL_ADMIN_CTSC: en.roleCtscAdmin,
    INTERNAL_ADMIN_LOCAL: en.roleLocalAdmin,
    SYSTEM_ADMIN: en.roleSystemAdmin
  };

  const provenanceLabels: Record<string, string> = {
    CFT_IDAM: en.provenanceCftIdam,
    SSO: en.provenanceSso,
    PI_AAD: en.provenanceB2c,
    CRIME_IDAM: en.provenanceCrimeIdam
  };

  const userRows = searchResult.users.map((user) => [
    { text: user.email, classes: "app-wrap-anywhere" },
    { text: roleLabels[user.role] || user.role },
    { text: provenanceLabels[user.userProvenance] || user.userProvenance },
    { html: `<a href="/manage-user?id=${encodeURIComponent(user.userId)}" class="govuk-link">${en.manageLink}</a>` }
  ]);

  // Build pagination following GOV.UK Design System pattern
  const { currentPage, totalPages } = searchResult;

  const paginationItems = [];
  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    paginationItems.push({
      number: pageNum,
      current: pageNum === currentPage,
      href: `/user-management?page=${pageNum}`
    });
  }

  const paginationPrevious =
    currentPage > 1
      ? {
          href: `/user-management?page=${currentPage - 1}`
        }
      : undefined;

  const paginationNext =
    currentPage < totalPages
      ? {
          href: `/user-management?page=${currentPage + 1}`
        }
      : undefined;

  res.render("user-management/index", {
    ...en,
    userRows,
    totalCount: searchResult.totalCount,
    currentPage: searchResult.currentPage,
    totalPages: searchResult.totalPages,
    paginationItems,
    paginationPrevious,
    paginationNext,
    filters,
    selectedFilterGroups,
    hasFilters: selectedFilterGroups.length > 0,
    errors: noResultsError ? [noResultsError] : undefined
  });
};

const postHandler = async (req: Request, res: Response) => {
  const filters = {
    email: req.body.email?.trim() || undefined,
    userId: req.body.userId?.trim() || undefined,
    userProvenanceId: req.body.userProvenanceId?.trim() || undefined,
    roles: Array.isArray(req.body.roles) ? req.body.roles : req.body.roles ? [req.body.roles] : undefined,
    provenances: Array.isArray(req.body.provenances) ? req.body.provenances : req.body.provenances ? [req.body.provenances] : undefined
  };

  const validationErrors = validateSearchFilters(filters);

  if (validationErrors.length > 0) {
    let searchResult: Awaited<ReturnType<typeof searchUsers>>;
    try {
      searchResult = await searchUsers({}, 1);
    } catch (error) {
      console.error("Error searching users during validation error handling:", {
        error,
        filters,
        timestamp: new Date().toISOString()
      });
      searchResult = {
        users: [],
        totalCount: 0,
        currentPage: 1,
        totalPages: 0
      };
    }

    return res.render("user-management/index", {
      ...en,
      users: searchResult.users,
      totalCount: searchResult.totalCount,
      currentPage: 1,
      totalPages: searchResult.totalPages,
      filters,
      errors: validationErrors
    });
  }

  const session = req.session as UserManagementSession;
  if (!session.userManagement) {
    session.userManagement = {};
  }

  session.userManagement.filters = filters;
  session.userManagement.page = 1;

  res.redirect("/user-management");
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];
