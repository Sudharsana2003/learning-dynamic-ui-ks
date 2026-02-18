import apiClient from './apiClient';

// ============================================================================
// TYPES & INTERFACES
// ============================================================================

export interface IssueCategory {
  id: number;
  name: string;
  display_order: number;
  is_active: boolean;
}

export interface TicketImage {
  id: number;
  image_url: string;
  uploaded_at: string;
}

export interface TicketMessage {
  id: number;
  ticket: number;
  sender: number | null;
  sender_type: 'USER' | 'SUPPORT';
  sender_name: string;
  message: string;
  image: string | null;
  image_url: string | null;
  created_at: string;
}

export interface TicketStatusHistory {
  id: number;
  status: string;
  description: string;
  changed_by: number | null;
  changed_by_name: string;
  created_at: string;
}

export interface SupportTicket {
  id: number;
  feedback_id: string;
  user: number | null;
  user_name: string;
  name: string;
  phone: string;
  email: string;
  source: 'WEB' | 'APP';
  issue_category: number;
  issue_category_name: string;
  ticket_description: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
  assigned_agent: number | null;
  assigned_agent_name: string;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
  images?: TicketImage[];
  status_history?: TicketStatusHistory[];
}

export interface TicketListResponse {
  results: SupportTicket[];
  count: number;
}

export interface TicketCreateResponse {
  message: string;
  ticket: SupportTicket;
}

export interface TicketMessagesResponse {
  messages: TicketMessage[];
  count: number;
}

export interface TicketTimelineResponse {
  timeline: TicketStatusHistory[];
}

export interface FAQ {
  id: number;
  category: number;
  question: string;
  answer: string;
}

export interface FAQCategory {
  id: number;
  name: string;
  display_order: number;
  faqs: FAQ[];
}

export interface MessageCreateResponse {
  message: string;
  data: TicketMessage;
}

// ============================================================================
// ISSUE CATEGORIES
// ============================================================================

/**
 * Get all active issue categories
 * Public endpoint - no authentication required
 */
export const getIssueCategories = async (): Promise<IssueCategory[]> => {
  const response = await apiClient.get('/user/tickets/categories/');
  // DRF ListAPIView returns paginated response with 'results' array
  return response.data.results || response.data || [];
};

// ============================================================================
// SUPPORT TICKETS (APP - Authenticated Users)
// ============================================================================

/**
 * Get all tickets for the authenticated user
 */
export const getUserTickets = async (): Promise<TicketListResponse> => {
  const response = await apiClient.get('/user/tickets/');
  return response.data;
};

/**
 * Get detailed information about a specific ticket
 */
export const getTicketById = async (ticketId: number): Promise<SupportTicket> => {
  const response = await apiClient.get(`/user/tickets/${ticketId}/`);
  return response.data;
};

/**
 * Create a new support ticket (authenticated user)
 * @param formData - FormData containing email, issue_category (ID), ticket_description, and optional images
 */
export const createSupportTicket = async (formData: FormData): Promise<TicketCreateResponse> => {
  const response = await apiClient.post('/user/tickets/', formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  });
  return response.data;
};

/**
 * Mark a ticket as resolved
 */
export const resolveTicket = async (ticketId: number): Promise<TicketCreateResponse> => {
  const response = await apiClient.post(`/user/tickets/${ticketId}/resolve/`);
  return response.data;
};

// ============================================================================
// TICKET MESSAGES
// ============================================================================

/**
 * Get all messages for a specific ticket
 */
export const getTicketMessages = async (ticketId: number): Promise<TicketMessagesResponse> => {
  const response = await apiClient.get(`/user/tickets/${ticketId}/messages/`);
  return response.data;
};

/**
 * Send a message on a ticket
 * @param ticketId - The ticket ID
 * @param message - The message text
 * @param image - Optional image file
 */
export const sendTicketMessage = async (
  ticketId: number,
  message: string,
  image?: any
): Promise<MessageCreateResponse> => {
  const formData = new FormData();
  formData.append('message', message);

  if (image) {
    formData.append('image', image);
  }

  const response = await apiClient.post(`/user/tickets/${ticketId}/send_message/`, formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  });
  return response.data;
};

// ============================================================================
// TICKET TIMELINE
// ============================================================================

/**
 * Get status history/timeline for a ticket
 */
export const getTicketTimeline = async (ticketId: number): Promise<TicketTimelineResponse> => {
  const response = await apiClient.get(`/user/tickets/${ticketId}/timeline/`);
  return response.data;
};

// ============================================================================
// FAQ
// ============================================================================

/**
 * Get all active FAQs grouped by category
 * Public endpoint - no authentication required
 * Returns FAQs with multi-language support based on Accept-Language header
 */
export const getFAQs = async (): Promise<FAQCategory[]> => {
  const response = await apiClient.get('/user/faq/');
  return response.data;
};
