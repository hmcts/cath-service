import { requireRole, USER_ROLES } from "@hmcts/auth";
import type { AuditLogFilters } from "@hmcts/system-admin-pages";
import * as auditLogService from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

interface ValidationErrors {
  email?: { text: string; href: string };
  userId?: { text: string; href: string };
  date?: { text: string; href: string };
}

const getHandler = async (req: Request, res: Response) => {
  const errors: ValidationErrors = {};
  const filters: AuditLogFilters = {};

  // Parse query parameters
  const email = req.query.email as string | undefined;
  const userId = req.query.userId as string | undefined;
  const day = req.query.day as string | undefined;
  const month = req.query.month as string | undefined;
  const year = req.query.year as string | undefined;
  const actions = req.query.actions ? (Array.isArray(req.query.actions) ? (req.query.actions as string[]) : [req.query.actions as string]) : undefined;
  const page = Number.parseInt(req.query.page as string, 10) || 1;

  // Validate and apply email filter
  if (email) {
    if (!auditLogService.validateEmail(email)) {
      errors.email = { text: en.invalidEmail, href: "#email" };
    } else {
      filters.email = email;
    }
  }

  // Validate and apply user ID filter
  if (userId) {
    if (!auditLogService.validateUserId(userId)) {
      errors.userId = { text: en.invalidUserId, href: "#userId" };
    } else {
      filters.userId = userId;
    }
  }

  // Validate and apply date filter
  if (day || month || year) {
    if (!day || !month || !year) {
      errors.date = { text: en.invalidDate, href: "#date-day" };
    } else {
      const parsedDate = auditLogService.parseDate(day, month, year);
      if (!parsedDate) {
        errors.date = { text: en.invalidDate, href: "#date-day" };
      } else {
        filters.date = parsedDate;
      }
    }
  }

  // Apply actions filter
  if (actions) {
    filters.actions = actions;
  }

  // Get audit logs and available actions
  const result = await auditLogService.getAuditLogs(filters, page);
  const availableActions = await auditLogService.getAvailableActions();

  res.render("audit-log-viewer/index", {
    ...en,
    title: en.listTitle,
    logs: result.logs,
    totalCount: result.totalCount,
    currentPage: result.currentPage,
    totalPages: result.totalPages,
    filters: {
      email: email || "",
      userId: userId || "",
      day: day || "",
      month: month || "",
      year: year || "",
      actions: actions || []
    },
    filters_heading: en.filters.heading,
    selectedFiltersText: en.filters.selectedFilters,
    clearFiltersText: en.filters.clearFilters,
    applyFiltersText: en.filters.applyFilters,
    showFiltersText: en.filters.showFilters,
    hideFiltersText: en.filters.hideFilters,
    emailLabel: en.filters.emailLabel,
    userIdLabel: en.filters.userIdLabel,
    userIdHint: en.filters.userIdHint,
    dateLabel: en.filters.dateLabel,
    dateHint: en.filters.dateHint,
    dayLabel: en.filters.dayLabel,
    monthLabel: en.filters.monthLabel,
    yearLabel: en.filters.yearLabel,
    actionsLabel: en.filters.actionsLabel,
    timestampHeader: en.tableHeaders.timestamp,
    emailHeader: en.tableHeaders.email,
    actionHeader: en.tableHeaders.action,
    viewHeader: en.tableHeaders.view,
    tableCaption: en.tableCaption,
    viewLinkText: en.viewLink,
    noResultsText: en.noResults,
    backToTopText: en.backToTop,
    scheduledJobLabel: en.scheduledJobLabel,
    availableActions,
    errors: Object.keys(errors).length > 0 ? errors : null,
    errorList: Object.keys(errors).length > 0 ? Object.values(errors) : null
  });
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
