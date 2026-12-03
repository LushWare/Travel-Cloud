import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import CountryCodeSelect from '../CountryCodeSelect';

describe('CountryCodeSelect', () => {
  it('finds and selects a country by its calling code', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<CountryCodeSelect value="US" onChange={onChange} />);

    await user.click(screen.getByRole('combobox', { name: 'Country calling code' }));
    await user.type(screen.getByRole('searchbox', { name: 'Search country or calling code' }), '+94');

    const listbox = screen.getByRole('listbox', { name: 'Countries' });
    const sriLanka = within(listbox).getByRole('option', { name: /Sri Lanka.*LK.*\+94/ });
    expect(within(listbox).getAllByRole('option')).toHaveLength(1);
    await user.click(sriLanka);

    expect(onChange).toHaveBeenCalledWith('LK');
  });
});