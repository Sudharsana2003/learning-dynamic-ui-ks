import apiClient from './apiClient';

export interface TicketResponse {
  message: string;
  ticket: {
    id: number;
    email: string;
    issue_category: string;
    ticket_description: string;
    status: string;
    created_at: string;
    updated_at: string;
    resolved_at: string | null;
    user: number;
    images: Array<{
      id: number;
      image_url: string;
      uploaded_at: string;
    }>;
  };
}

export const createSupportTicket = async (formData: FormData): Promise<TicketResponse> => {
  const response = await apiClient.post('/user/tickets/', formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  });

  return response.data;
};

export const getUserTickets = async (): Promise<TicketResponse['ticket'][]> => {
  const response = await apiClient.get('/user/tickets/');
  return response.data;
};

export const getTicketById = async (ticketId: number): Promise<TicketResponse['ticket']> => {
  const response = await apiClient.get(`/user/tickets/${ticketId}/`);
  return response.data;
};
