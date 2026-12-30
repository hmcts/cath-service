import { requireRole, USER_ROLES } from "@hmcts/auth";
import type { AuditLogFilters } from "@hmcts/system-admin-pages";
import * as auditLogService from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const getHandler = async (req: Request, res: Response) => {
  const email = req.query.email as string | undefined;
  const userId = req.query.userId as string | undefined;
  const day = req.query.day as string | undefined;
  const month = req.query.month as string | undefined;
  const year = req.query.year as string | undefined;
  const actions = parseActions(req.query.actions);
  const page = Number.parseInt(req.query.page as string, 10) || 1;

  const emailFilter = validateEmailFilter(email);
  const userIdFilter = validateUserIdFilter(userId);
  const dateFilter = validateDateFilter(day, month, year);

  const errors: ValidationErrors = { ...emailFilter.errors, ...userIdFilter.errors, ...dateFilter.errors };
  const filters: AuditLogFilters = { ...emailFilter.filters, ...userIdFilter.filters, ...dateFilter.filters, ...(actions ? { actions } : {}) };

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
    availableActions,
    errors: Object.keys(errors).length > 0 ? errors : null,
    errorList: Object.keys(errors).length > 0 ? Object.values(errors) : null
  });
};

function parseActions(actions: Request["query"][string]) {
  if (!actions) {
    return undefined;
  }
  return Array.isArray(actions) ? (actions as string[]) : [actions as string];
}

function validateEmailFilter(email: string | undefined): FilterResult {
  if (!email) {
    return {};
  }
  return auditLogService.validateEmail(email) ? { filters: { email } } : { errors: { email: { text: en.invalidEmail, href: "#email" } } };
}

function validateUserIdFilter(userId: string | undefined): FilterResult {
  if (!userId) {
    return {};
  }
  return auditLogService.validateUserId(userId) ? { filters: { userId } } : { errors: { userId: { text: en.invalidUserId, href: "#userId" } } };
}

function validateDateFilter(day: string | undefined, month: string | undefined, year: string | undefined): FilterResult {
  if (!day && !month && !year) {
    return {};
  }
  const parsedDate = day && month && year ? auditLogService.parseDate(day, month, year) : null;
  return parsedDate ? { filters: { date: parsedDate } } : { errors: { date: { text: en.invalidDate, href: "#date-day" } } };
}

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];

interface ValidationErrors {
  email?: { text: string; href: string };
  userId?: { text: string; href: string };
  date?: { text: string; href: string };
}

interface FilterResult {
  errors?: ValidationErrors;
  filters?: AuditLogFilters;
}
