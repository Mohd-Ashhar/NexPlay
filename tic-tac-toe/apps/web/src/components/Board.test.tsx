import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { board } from '../../test/fixtures';
import { Board } from './Board';

function cell(row: number, col: number) {
  const group = screen.getByRole('group', { name: 'Game board' });
  return within(group).getByRole('button', { name: new RegExp(`^Row ${row}, column ${col}:`) });
}

describe('Board', () => {
  it('renders nine labelled cells describing their contents', () => {
    render(
      <Board
        board={board('X--', '-O-', '---')}
        winningLine={null}
        winner={null}
        interactive={false}
      />,
    );

    expect(within(screen.getByRole('group')).getAllByRole('button')).toHaveLength(9);
    expect(cell(1, 1)).toHaveAccessibleName('Row 1, column 1: X');
    expect(cell(2, 2)).toHaveAccessibleName('Row 2, column 2: O');
    expect(cell(3, 3)).toHaveAccessibleName('Row 3, column 3: empty');
  });

  it('sends the row and column of an empty cell when it is the player’s turn', async () => {
    const onPlay = vi.fn();
    render(
      <Board
        board={board('X--', '---', '---')}
        winningLine={null}
        winner={null}
        interactive
        previewSymbol="O"
        onPlay={onPlay}
      />,
    );

    await userEvent.click(cell(2, 3));
    expect(onPlay).toHaveBeenCalledWith(1, 2);
    expect(cell(2, 3)).toHaveAttribute('aria-disabled', 'false');
  });

  it('sends clicks on occupied cells too, so the server can reject them with a reason', async () => {
    const onPlay = vi.fn();
    render(
      <Board
        board={board('X--', '---', '---')}
        winningLine={null}
        winner={null}
        interactive
        onPlay={onPlay}
      />,
    );

    await userEvent.click(cell(1, 1));
    expect(onPlay).toHaveBeenCalledWith(0, 0);
    expect(cell(1, 1)).toHaveAttribute('aria-disabled', 'true');
  });

  it('sends clicks made out of turn when the board accepts input', async () => {
    const onPlay = vi.fn();
    render(
      <Board
        board={board('---', '---', '---')}
        winningLine={null}
        winner={null}
        interactive={false}
        acceptsInput
        onPlay={onPlay}
      />,
    );

    await userEvent.click(cell(2, 2));
    expect(onPlay).toHaveBeenCalledWith(1, 1);
    expect(cell(2, 2)).toHaveAttribute('aria-disabled', 'true');
  });

  it('ignores every click when the board does not accept input, but keeps cells focusable', async () => {
    const onPlay = vi.fn();
    render(
      <Board
        board={board('---', '---', '---')}
        winningLine={null}
        winner={null}
        interactive={false}
        onPlay={onPlay}
      />,
    );

    await userEvent.click(cell(2, 2));
    expect(onPlay).not.toHaveBeenCalled();
    expect(cell(2, 2)).toHaveAttribute('aria-disabled', 'true');
    expect(cell(2, 2)).not.toBeDisabled(); // still reachable with the keyboard
  });

  it('marks the board busy while a move awaits the server', () => {
    render(
      <Board
        board={board('---', '---', '---')}
        winningLine={null}
        winner={null}
        interactive={false}
        busy
      />,
    );
    expect(screen.getByRole('group')).toHaveAttribute('aria-busy', 'true');
  });

  it('draws only marks that arrive after the first render, not ones already there', () => {
    const { container, rerender } = render(
      <Board
        board={board('X--', '---', '---')}
        winningLine={null}
        winner={null}
        interactive={false}
      />,
    );
    expect(container.querySelectorAll('.chalk-stroke')).toHaveLength(0);

    rerender(
      <Board
        board={board('X--', '-O-', '---')}
        winningLine={null}
        winner={null}
        interactive={false}
      />,
    );
    expect(container.querySelectorAll('.chalk-stroke')).toHaveLength(1); // the new O
  });

  it('strikes through the winning line', () => {
    render(
      <Board
        board={board('XXX', 'OO-', '---')}
        winningLine={[
          [0, 0],
          [0, 1],
          [0, 2],
        ]}
        winner="X"
        interactive={false}
      />,
    );
    expect(screen.getByTestId('winning-stroke')).toBeInTheDocument();
  });
});
