import { prisma } from "@hmcts/postgres-prisma";

export enum AuditLogAction {
  ADD_COURT = "Add court",
  ADD_JURISDICTION = "Add jurisdiction",
  ADD_REGION = "Add region",
  ADD_SUB_JURISDICTION = "Add sub-jurisdiction",
  BLOB_EXPLORER_DOWNLOAD = "Blob explorer download",
  BLOB_EXPLORER_RESUBMISSION = "Blob explorer resubmission",
  BLOB_EXPLORER_SEND_SUBSCRIPTION_EMAIL = "Blob explorer send subscription email",
  BLOB_EXPLORER_SEND_TO_COURTEL = "Blob explorer send to Courtel",
  BLOB_EXPLORER_SEND_TO_THIRD_PARTY = "Blob explorer send to third party subscribers",
  CREATE_THIRD_PARTY_USER = "Create third party user",
  DELETE_COURT = "Delete court",
  DELETE_COURT_PUBLICATIONS = "Delete court publications",
  DELETE_COURT_SUBSCRIPTIONS = "Delete court subscriptions",
  DELETE_JURISDICTION = "Delete jurisdiction",
  DELETE_LOCATION_JURISDICTION = "Delete location jurisdiction",
  DELETE_REGION = "Delete region",
  DELETE_SUB_JURISDICTION = "Delete sub-jurisdiction",
  DELETE_THIRD_PARTY_USER = "Delete third party user",
  DELETE_USER = "Delete user",
  DOWNLOAD_MI_REPORT = "Download MI report",
  HIDE_LIST_TYPE = "Hide list type",
  LOCATION_MIGRATION = "Location migration",
  LOCATION_MIGRATION_DRY_RUN = "Location migration dry run",
  MANUAL_UPLOAD = "Manual upload",
  MIGRATE_PUBLICATIONS = "Migrate publications",
  MIGRATE_PUBLICATIONS_CHECK_NEW_DATA = "Migrate publications check for new data",
  MIGRATE_PUBLICATIONS_DRY_RUN = "Migrate publications dry run",
  MIGRATE_PUBLICATIONS_OG_TEST_UPLOAD = "Migrate publications OG test upload",
  MIGRATE_PUBLICATIONS_RUN_FINISHED = "Migrate publications run finished",
  MIGRATE_USERS = "Migrate users",
  MIGRATE_USERS_DRY_RUN = "Migrate users dry run",
  MIGRATE_USERS_RUN_FINISHED = "Migrate users run finished",
  MIGRATE_REVERSE_USERS = "Reverse migrate users",
  MIGRATE_REVERSE_USERS_DRY_RUN = "Reverse migrate users dry run",
  MIGRATE_REVERSE_USERS_RUN_FINISHED = "Reverse migrate users run finished",
  NON_STRATEGIC_UPLOAD = "Non strategic upload",
  PIP_CONNECTION_CHECK = "PIP connection check",
  REFERENCE_DATA_UPLOAD = "Reference data upload",
  REMOVE_LIST = "Remove list",
  SHOW_LIST_TYPE = "Show list type",
  TEST_DATA_CLEANUP_APPROVE = "Test data clean-up approve",
  TEST_DATA_CLEANUP_REJECT = "Test data clean-up reject",
  TEST_DATA_CLEANUP_REQUEST = "Test data clean-up request",
  TEST_DATA_CLEANUP_RUN = "Test data clean-up run",
  UPDATE_COURT = "Update court",
  UPDATE_LOCATION_JURISDICTION = "Update location jurisdiction",
  UPDATE_THIRD_PARTY_OAUTH_CONFIG = "Update third party OAuth config",
  UPDATE_THIRD_PARTY_SUBSCRIBER_STATUS = "Update third party subscriber status",
  UPDATE_THIRD_PARTY_SUBSCRIPTIONS = "Update third party subscriptions",
  VIEW_THIRD_PARTY_SUBSCRIBER_STATUS = "View third party subscriber status"
}

export interface AuditLogData {
  userId: string;
  userEmail: string;
  userRole: string;
  userProvenance: string;
  action: string;
  details?: string;
}

export async function logAction(data: AuditLogData): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        userId: data.userId,
        userEmail: data.userEmail,
        userRole: data.userRole,
        userProvenance: data.userProvenance,
        action: data.action,
        details: data.details
      }
    });
  } catch (error) {
    console.error("Failed to create audit log entry:", error);
    throw error;
  }
}
