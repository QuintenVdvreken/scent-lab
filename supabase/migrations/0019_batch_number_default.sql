-- Batchnummers zonder het oude voorvoegsel "GL-" (van Geurlab): de code van het idee komt vooraan. Veilig om meerdere keren uit te voeren.

-- 1. Nieuwe standaard voor nieuwe profielen.
alter table public.profiles alter column batch_format set default '{CODE}-{YY}{MM}{DD}-{NN}';

-- 2. Alleen profielen die nog exact de oude standaard hebben. Een eigen formaat blijft staan.
--    Bestaande batchnummers worden nooit herschreven en blijven vindbaar.
update public.profiles
   set batch_format = '{CODE}-{YY}{MM}{DD}-{NN}'
 where batch_format = 'GL-{YY}{MM}{DD}-{CODE}-{NN}';
