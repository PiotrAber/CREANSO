# Creanso CMS v.1

[Otwórz panel](https://piotraber.github.io/CREANSO/CMS%20v.1/)

## Korzystanie z aplikacji

1. W **Ustawieniach** administrator dodaje konta i kategorie. Wyłączenie konta kończy jego sesje. Każdy użytkownik może zmienić własne hasło w menu konta.
2. **Klienci** zawierają kartotekę kontaktową i rozliczeniową. Wybierz firmę, aby uzupełnić dane, dodać zadanie albo wyświetlić jej raport. Wyszukiwarka obejmuje też NIP, osobę kontaktową, telefon i adresy e-mail.
3. **Zadania** obejmują pozycje rozliczeniowe, darmowe i estymacje. Po rozliczeniu estymacji zmień jej typ w istniejącym wpisie. Dodanie drugiego wpisu podwoiłoby kwotę.
4. **Pulpit** sumuje rozliczenia i estymacje, pokazuje koszty oraz różnicę. Darmowe zadania mają zerową kwotę i własny licznik. Po zalogowaniu i odświeżeniu strony panel otwiera cały 2027 rok. Ręcznie wybrany zakres dat obowiązuje we wszystkich zakładkach do ponownego wczytania strony. Wpisy miesięczne z importu mają datę pierwszego dnia miesiąca.
5. W **Raportach** wybierz miesiąc, kwartał, rok lub własny zakres włącznie z datą końcową. Po ustawieniu filtrów wybierz **Pobierz CSV** albo **Drukuj / PDF** i zapis do PDF w dialogu przeglądarki. Raport klienta uwzględnia jego koszty stałe i koszty zadań. Filtr typu zadania zawęża również koszty do tych przypisanych konkretnym zadaniom. Eksport pomija kontakty, pola fakturowe i notatki wewnętrzne.

### Zmiana okresu i logo klienta

Strzałki obok daty przechodzą do sąsiedniego miesiąca, kwartału lub roku. Zakresy złożone z pełnych miesięcy przesuwają się o tyle samo miesięcy. Dla pozostałych zakresów zachowana jest liczba dni.

Kliknij ikonę na karcie klienta lub wybierz **Edytuj kartotekę**. W sekcji **Logo i kolor** wybierz plik graficzny do 8 MB (PNG, JPG, WebP, GIF lub SVG) albo wklej bezpośredni adres HTTPS do obrazu. Plik zostanie zapisany jako miniatura w bazie CMS. Obraz z linku jest pobierany przez przeglądarkę z serwera wskazanego w adresie. Jeśli obraz się nie wczyta, pojawią się inicjały. Wybrany kolor określa tło inicjałów albo obwódkę logo. **Auto** przywraca domyślną kolorystykę.

### Role i pisownia nazw użytkowników

W **Ustawieniach → Użytkownicy** wybierz ołówek przy aktywnym koncie lub **Dodaj użytkownika**. W polu **Rola** wybierz **Administrator**, **Office Manager** lub **Użytkownik** i zapisz. Tylko administrator może zmieniać role innych kont. Rola konta głównego pozostaje stała. Nadanie lub odebranie uprawnień administratora kończy wszystkie sesje zmienionego konta. Aby wyłączyć konto innego administratora, najpierw zmień jego rolę.

Podczas tworzenia konta wpisz login z docelową wielkością liter. CMS zachowa ją w panelu, przy zadaniach i notatkach oraz w raportach. Przy logowaniu wielkość liter nie ma znaczenia. Starsze konta początkowo wyświetlają się z wielką pierwszą literą. Administrator może poprawić pisownię ikoną ołówka w sekcji **Ustawienia → Użytkownicy**. Zmiana obejmuje również wcześniejsze wpisy, zachowuje hasło i przypisanie autorów.

### Wykresy w raportach

Pod tabelami znajdziesz wynik każdego miesiąca, udział kategorii i ranking klientów. Wykresy uwzględniają okres i filtry raportu. Kreska oznacza miesiąc bez wpisów. W dwóch ostatnich wykresach możesz niezależnie wybrać przychód, koszty lub liczbę zadań. Ranking pokazuje pięć najwyższych dodatnich wartości. Możesz rozwinąć listę i kliknąć nazwę klienta, aby otworzyć jego kartę. Wykresy są dostępne w aplikacji. Eksport CSV i PDF obejmuje dane tabelaryczne.

### Archiwum klientów

Administrator znajdzie na karcie klienta **Przenieś do archiwum** i **Usuń klienta**. Archiwizacja usuwa klienta z aktywnej listy i wyboru przy dodawaniu nowych zadań. Dotychczasowe wpisy nadal są dostępne w raportach i na pulpicie. Aby wznowić pracę, w zakładce **Klienci** wybierz **Archiwum**, otwórz kartotekę i kliknij **Przywróć klienta**.

Trwałe usunięcie wymaga potwierdzenia nazwą klienta. Obejmuje wszystkie jego zadania i powiązane notatki ze wszystkich okresów. Zmienia sumy w raportach, usuwa także koszty klienta i jego zadań. Koszty ogólne pozostają w bazie.

### Koszty i ID zadań · v. 261217 2000

Każdy zalogowany użytkownik może dodać koszt zadania. Administrator i Office Manager mogą dodawać koszty firmy. Tylko administrator dodaje koszty stałe klienta, edytuje i usuwa zapisane koszty.

W **Ustawieniach → Użytkownicy** administrator wybiera rolę **Office Manager** przy tworzeniu konta albo po kliknięciu ołówka przy istniejącym koncie. To konto zachowuje dostęp zwykłego użytkownika do danych i raportów. W zakładce **Koszty → Koszty firmy** wybierz **Dodaj koszt**, wpisz nazwę, kategorię, kwotę, datę i opcjonalną notatkę. Koszt jest uwzględniany raz w wyniku firmy. Nie obciąża konkretnego klienta ani zadania. Przy nowych wydatkach zapisywany jest autor. Starsze pozycje bez autora mają oznaczenie „—”.

Kategoria TOOL odpowiada kategorii zadań TOOLS. Kliknięcie kwoty kategorii filtruje tabelę. Notatka przy koszcie jest widoczna dla zespołu i nie trafia do raportu.

- **Ogólny** to pojedynczy koszt firmy. Wcześniejsze koszty działów pozostają w tej grupie.
- **Stały klienta** dodasz przyciskiem **Dodaj koszt stały** u góry karty klienta albo przez **Koszty → Dodaj koszt → Stały klienta**. Nalicza się co miesiąc w dniu pierwszego naliczenia lub w ostatnim dniu krótszego miesiąca. Data końcowa jest wliczana. Edycja lub usunięcie dotyczy całej serii. Aby zmienić stawkę od konkretnego miesiąca, zakończ poprzednią serię i dodaj nową. Archiwizacja klienta nie kończy naliczania.
- **Do zadania** można dodać od razu przy tworzeniu zadania. Kolejne pozycje dodasz podczas edycji zadania. Na telefonie przycisk **Dodaj koszt** jest także na liście zadań, tuż pod nazwą i danymi zadania. Dziedziczą klienta i datę zadania. Zmiana tych danych i usunięcie zadania z kosztami wymagają uprawnień administratora.

ID zadania składa się ze skrótu nazwy klienta i kolejnego numeru, np. ML0004. Klienci o tym samym skrócie współdzielą numerację. ID zostaje przy zadaniu po edycji. Usunięcie zadania nie zwalnia numeru.

### Notatki do zadań

Pierwszą notatkę możesz wpisać przy dodawaniu zadania. Kliknij ikonę w kolumnie **Notatki** przy konkretnej pozycji w zakładce **Zadania** lub na karcie klienta, aby dodać kolejną albo edytować istniejącą. Licznik pokazuje liczbę notatek przypisanych do tego wpisu. Wyszukiwarka obejmuje treść notatek.

Zalogowane osoby mogą czytać i edytować notatki zespołu. Aplikacja wyświetla autora i datę, a po zmianach także ostatniego redaktora i czas edycji. Samą notatkę może usunąć autor lub administrator. Usunięcie zadania usuwa przypisane mu notatki. Notatki nie trafiają do CSV ani do wydruku.

### Sortowanie i porównanie miesięcy

Kliknij nazwę kolumny, żeby posortować wiersze. Drugie kliknięcie odwraca kolejność. Na mniejszych ekranach lista **Sortuj wg** uwzględnia również schowane kolumny. Brakujące wartości trafiają na koniec.

Na pulpicie, w kartotece i archiwum klientów oraz w raportach pierwszy i domyślny widok to **Miesiąc po miesiącu**. Przycisk **Łącznie** przełącza tabelę na podsumowanie całego okresu. W kartotece każdy klient ma osobny wiersz. Kolumny pokazują kolejne miesiące wybranego okresu i sumę. Na pulpicie oraz w kartotece możesz wybrać kategorię i porównać przychody, pozycje rozliczeniowe, estymacje lub liczby zadań. Kreska oznacza brak wpisów. Filtry i wyszukiwanie wpływają na sumy na dole tabeli.

Na karcie klienta sekcja **Zadania klienta** domyślnie grupuje zadania według miesięcy i pokazuje sumę za każdy miesiąc. Przycisk **Lista** wyłącza grupowanie. Osobna zakładka **Zadania** otwiera się w widoku listy. W **Raportach** widok miesięczny dodaje do CSV i wydruku rozbicie klientów i kategorii na miesiące. Aby pominąć te dodatkowe tabele, przed eksportem wybierz **Łącznie**. Pliki zachowują standardową kolejność raportu.

Wszystkie aktywne konta mają dostęp do wspólnej kartoteki i finansów, w tym kosztów oraz raportów. Mogą tworzyć i edytować zadania i kartoteki. Użytkownik może usunąć własne zadanie, administrator także zadania innych osób.

## Architektura

GitHub Pages udostępnia wejście przez `index.html`. Przekierowanie otwiera aplikację i API we wspólnej domenie Sites. Wdrożenie serwera jest oddzielne od aktualizacji kodu na GitHubie. Dane są w bazie D1 z wiązaniem `DB`. Do repozytorium nie należy dodawać danych klientów, wyeksportowanych raportów, plików środowiskowych ani lokalnej bazy.

- React, TypeScript, Vite i Vinext. Funkcja serwerowa w `app/api/cms/route.ts`.
- Migracje D1 w `drizzle/`, definicje tabel w `db/schema.ts`. Wartości pieniężne są zapisywane jako całkowita liczba groszy.
- Pierwsze logowanie administratora wymaga sekretu serwera `BOSS_HASH` w formacie `hex(sól).hex(skrót)`. Losowa sól ma 16 bajtów. PBKDF2-SHA256 używa 100000 iteracji i 32 bajtów wyjścia. Po inicjalizacji obowiązuje skrót w bazie.
- Losowy identyfikator sesji jest przekazywany w cookie HttpOnly. Serwer odrzuca modyfikacje spoza własnej domeny, ogranicza liczbę prób logowania i sprawdza uprawnienia. Sesja wygasa po 12 godzinach.
- Import początkowy jest dostępny wyłącznie dla administratora i wymaga pustej bazy klientów, zadań i kosztów. Źródło importu pozostaje poza repozytorium.

## Praca lokalna

Wymagany jest Node.js 24 i npm. W osobnym środowisku testowym ustaw własny sekret BOSS_HASH dla lokalnego Workera. Użyj osobnej bazy. Po instalacji i zbudowaniu aplikacji zastosuj każdą brakującą migrację tylko raz w kolejności numerów.

```sh
npm run install:ci
npm test
npm run build
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_gigantic_the_captain.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0001_entry_notes.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0002_client_archive.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0003_user_spelling.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0004_client_icons.sql
npm start
```

Po zmianie schematu wygeneruj kolejną migrację przez `npm run db:generate`. Pliki poprzednich migracji pozostają bez zmian.
